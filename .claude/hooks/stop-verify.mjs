#!/usr/bin/env node
// Stop hook: before Claude ends its turn, run `pnpm verify:fast` if code changed since the
// last green run. On failure, exit code 2 sends the tail of the output back to Claude, which
// then keeps working. The hook never loops: when Claude is already continuing because of this
// hook (`stop_hook_active`), stopping is allowed.
//
// Skipped silently when: not a git repository, no package.json / node_modules, no
// `verify:fast` script yet (before M00-04), or no changed code files.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const stampFile = path.join(root, '.claude', '.verify-stamp');
const isWindows = process.platform === 'win32';

const CODE_FILE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|json|jsonc|css|html|rs|toml|ya?ml)$/i;
const NOT_CODE =
  /^(docs|fixtures)\/|^\.claude\/|(^|\/)(node_modules|dist|target|coverage|playwright-report|test-results|__screenshots__)\//;

function allowStop() {
  process.exit(0);
}

function readInput() {
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
}

function changedCodeFiles() {
  const result = spawnSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.status !== 0) return null;

  const entries = result.stdout.split('\0');
  const files = [];
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (!entry || entry.length < 4) continue;
    const status = entry.slice(0, 2);
    files.push(entry.slice(3));
    if (status.includes('R') || status.includes('C')) i += 1; // skip the original path of renames/copies
  }
  return files.filter((file) => CODE_FILE.test(file) && !NOT_CODE.test(file)).sort();
}

function fingerprint(files) {
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file);
    hash.update('\0');
    const absolute = path.join(root, file);
    hash.update(existsSync(absolute) ? readFileSync(absolute) : Buffer.from('<deleted>'));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function tail(text, lines) {
  return text.split(/\r?\n/).slice(-lines).join('\n');
}

const input = readInput();
if (input.stop_hook_active) allowStop();

const packageJsonPath = path.join(root, 'package.json');
if (!existsSync(packageJsonPath) || !existsSync(path.join(root, 'node_modules'))) allowStop();

let packageJson;
try {
  packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
} catch {
  allowStop();
}
if (!packageJson?.scripts?.['verify:fast']) allowStop();

const files = changedCodeFiles();
if (!files || files.length === 0) allowStop();

const stamp = fingerprint(files);
if (existsSync(stampFile) && readFileSync(stampFile, 'utf8').trim() === stamp) allowStop();

const run = spawnSync('pnpm', ['-s', 'verify:fast'], {
  cwd: root,
  encoding: 'utf8',
  shell: isWindows,
  timeout: 280_000,
  maxBuffer: 64 * 1024 * 1024,
});

if (run.status === 0) {
  try {
    mkdirSync(path.dirname(stampFile), { recursive: true });
    writeFileSync(stampFile, `${stamp}\n`);
  } catch {
    // A missing stamp only means the next stop verifies again.
  }
  allowStop();
}

const timedOut = run.error?.code === 'ETIMEDOUT' || run.signal === 'SIGTERM';
const output = `${run.stdout ?? ''}\n${run.stderr ?? ''}`.trim();
const message = timedOut
  ? 'pnpm verify:fast did not finish within 280 s. Its budget is 60 s — find out what made it slow before ending the turn.'
  : [
      'pnpm verify:fast failed after your changes. Fix the cause before ending the turn,',
      'or state clearly in your reply why the tree is red on purpose (e.g. waiting for a maintainer decision).',
      '',
      tail(output, 60),
    ].join('\n');

process.stderr.write(`${message}\n`);
process.exit(2);
