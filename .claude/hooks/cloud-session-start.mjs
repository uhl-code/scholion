#!/usr/bin/env node
// SessionStart hook, cloud sessions only (CLAUDE_CODE_REMOTE=true); locally it does nothing.
// Checks the toolchain that .claude/cloud-setup.sh provisions, installs the workspace's
// dependencies and Playwright's browsers for this checkout, and tells Claude what is missing, so
// that the first command and the Stop hook's verify:fast do not fail for reasons of the VM.
// What it prints goes into Claude's context.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

if (process.env.CLAUDE_CODE_REMOTE !== 'true') process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const report = [];

const pinned = readFileSync(path.join(root, '.node-version'), 'utf8').trim();
if (process.versions.node.split('.')[0] !== pinned.split('.')[0]) {
  report.push(
    `Node ${process.versions.node} runs here, the repository pins ${pinned}: the cloud environment's ` +
      'setup script (.claude/cloud-setup.sh) is missing, failed or out of date. Tell the maintainer; ' +
      'do not work around it with another Node.',
  );
} else {
  const run = (command, args) =>
    spawnSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const install = run('pnpm', ['install', '--frozen-lockfile']);
  report.push(
    install.status === 0
      ? 'Dependencies installed (pnpm install --frozen-lockfile).'
      : `pnpm install failed:\n${(install.stderr || install.stdout).slice(-2000)}`,
  );
  if (install.status === 0) {
    const browsers = run('pnpm', [
      '--filter',
      '@scholion/test-utils',
      'exec',
      'playwright',
      'install',
      'chromium',
      'firefox',
      'webkit',
    ]);
    report.push(
      browsers.status === 0
        ? 'Playwright browsers present: Chromium, Firefox, WebKit.'
        : 'Playwright browsers missing: the environment must allow cdn.playwright.dev and ' +
            'playwright.download.prss.microsoft.com (CLAUDE.md, "Cloud sessions"). Browser tests ' +
            'and e2e cannot run until then; say so instead of skipping them.',
    );
  }
}

console.log(`Cloud session setup:\n- ${report.join('\n- ')}`);
