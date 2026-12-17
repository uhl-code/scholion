#!/usr/bin/env node
// SessionStart hook, cloud sessions only (CLAUDE_CODE_REMOTE=true); locally it does nothing.
// Checks the toolchain that .claude/cloud-setup.sh provisions, sets this checkout's commit identity,
// installs the workspace's dependencies and Playwright's browsers, starts Docker for the visual
// tests, and tells Claude what is missing, so that the first command and the Stop hook's
// verify:fast do not fail for reasons of the VM. What it prints goes into Claude's context.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

if (process.env.CLAUDE_CODE_REMOTE !== 'true') process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const report = [];
const run = (command, args) =>
  spawnSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });

// The cloud's git config commits as "Claude" and signs with a key GitHub does not know, which marks
// every commit "Unverified". The repository is public: commits carry the maintainer's noreply
// address (.claude/rules/github.md) and stay unsigned, as from his laptop. Local to this checkout.
const identity = [
  ['user.name', 'uhl-code'],
  ['user.email', '291263972+uhl-code@users.noreply.github.com'],
  ['commit.gpgsign', 'false'],
];
const gitFailed = identity.filter(([key, value]) => run('git', ['config', key, value]).status !== 0);
report.push(
  gitFailed.length === 0
    ? 'Commits: as uhl-code with the noreply address, unsigned (git config of this checkout).'
    : `Setting git ${gitFailed.map(([key]) => key).join(', ')} failed: set them before committing.`,
);

const pinned = readFileSync(path.join(root, '.node-version'), 'utf8').trim();
if (process.versions.node.split('.')[0] !== pinned.split('.')[0]) {
  report.push(
    `Node ${process.versions.node} runs here, the repository pins ${pinned}: the cloud environment's ` +
      'setup script (.claude/cloud-setup.sh) is missing, failed or out of date. Tell the maintainer; ' +
      'do not work around it with another Node.',
  );
} else {
  const install = run('pnpm', ['install', '--frozen-lockfile']);
  report.push(
    install.status === 0
      ? 'Dependencies installed (pnpm install --frozen-lockfile).'
      : `pnpm install failed:\n${(install.stderr || install.stdout).slice(-2000)}`,
  );
  if (install.status === 0) {
    const browsers = ['chromium', 'firefox', 'webkit'];
    const playwright = (extra) =>
      run('pnpm', [
        '--filter',
        '@scholion/test-utils',
        'exec',
        'playwright',
        'install',
        ...extra,
        ...browsers,
      ]);
    // The setup script installs the system libraries of the Playwright version it pins; a newer
    // version from Renovate can need more, which --with-deps adds (the hook runs as root).
    const installed = playwright([]).status === 0 || playwright(['--with-deps']).status === 0;
    report.push(
      installed
        ? 'Playwright browsers present: Chromium, Firefox, WebKit.'
        : 'Playwright browsers missing: the environment must allow cdn.playwright.dev and ' +
            'playwright.download.prss.microsoft.com (CLAUDE.md, "Cloud sessions"). Browser tests ' +
            'and e2e cannot run until then; say so instead of skipping them.',
    );
  }
}

// The image has Docker but does not start its daemon. The visual projects of `pnpm e2e` run their
// browsers in Playwright's image (ADR-0015); pulling it stays a step of its own (CLAUDE.md).
const dockerUp = () => run('docker', ['info', '--format', '{{.ServerVersion}}']).status === 0;
if (!existsSync('/usr/bin/dockerd')) {
  report.push('Docker is not installed: the visual projects of pnpm e2e cannot run here.');
} else {
  if (!dockerUp()) {
    spawn('dockerd', [], { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 30 && !dockerUp(); i++) spawnSync('sleep', ['1']);
  }
  report.push(
    dockerUp()
      ? 'Docker running (for the visual projects: browser-server.ts pull once per session).'
      : 'Docker did not start: the visual projects of pnpm e2e cannot run until it does.',
  );
}

console.log(`Cloud session setup:\n- ${report.join('\n- ')}`);
