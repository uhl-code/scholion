#!/usr/bin/env node
// PostToolUse hook (Edit|MultiEdit|Write): format the file Claude just changed.
// Never blocks Claude: every path ends with exit code 0.
//
// - Prettier for web files, only if it is installed in the repository (after M00-03).
// - rustfmt for Rust files, if available.
// - docs/, fixtures/ and .claude/ are never formatted: fixtures must stay byte-identical
//   to what the app generates, and specs keep their hand-made layout.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const PRETTIER_EXTENSIONS = new Set([
  '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs',
  '.json', '.jsonc', '.css', '.html', '.yml', '.yaml', '.md',
]);

const SKIP = [
  /^docs\//,
  /^fixtures\//,
  /^\.claude\//,
  /(^|\/)node_modules\//,
  /(^|\/)dist\//,
  /(^|\/)target\//,
  /(^|\/)\.scholion\//,
  /(^|\/)__screenshots__\//,
  /pnpm-lock\.yaml$/,
  /\.snap$/,
];

function main() {
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    return;
  }

  const file = input?.tool_input?.file_path;
  if (typeof file !== 'string' || file.length === 0) return;

  const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const absolute = path.resolve(root, file);
  if (!existsSync(absolute)) return;

  const relative = path.relative(root, absolute).split(path.sep).join('/');
  if (relative.startsWith('..') || SKIP.some((pattern) => pattern.test(relative))) return;

  const extension = path.extname(relative).toLowerCase();
  const isWindows = process.platform === 'win32';
  const options = { cwd: root, stdio: 'ignore', shell: isWindows, timeout: 25_000 };

  if (PRETTIER_EXTENSIONS.has(extension)) {
    const prettier = path.join(root, 'node_modules', '.bin', isWindows ? 'prettier.cmd' : 'prettier');
    if (existsSync(prettier)) {
      spawnSync(prettier, ['--write', '--log-level', 'warn', absolute], options);
    }
    return;
  }

  if (extension === '.rs') {
    spawnSync('rustfmt', ['--edition', '2021', absolute], options);
  }
}

try {
  main();
} catch {
  // Formatting is a convenience; it must never interrupt editing.
}
process.exit(0);
