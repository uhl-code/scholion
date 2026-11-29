#!/usr/bin/env node
// Prints the project status for skills (/next-task, /milestone-plan): current milestone,
// next open tasks, the "Jetzt" section of PROGRESS.md and a short git summary.
// Never fails: missing files or a missing git repository are reported as text.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const out = [];

function milestoneStatus() {
  const dir = path.join(root, 'docs', 'roadmap');
  if (!existsSync(dir)) return out.push('No docs/roadmap directory found.');

  const files = readdirSync(dir).filter((name) => /^M\d\d-.*\.md$/.test(name)).sort();
  const overview = [];
  let current = null;

  for (const name of files) {
    const text = readFileSync(path.join(dir, name), 'utf8');
    const title = (text.match(/^#\s+(.+)$/m)?.[1] ?? name).trim();
    const open = [...text.matchAll(/^- \[ \] \*\*(M\d\d-\d+[a-z]?) ([^*]+?)\.?\*\*/gm)].map((m) => `${m[1]} ${m[2]}`);
    const done = (text.match(/^- \[x\] /gim) ?? []).length;
    overview.push(`${title}: ${done}/${done + open.length} done`);
    if (!current && open.length > 0) current = { title, file: `docs/roadmap/${name}`, open, done };
  }

  out.push('## Roadmap');
  out.push(...overview.map((line) => `- ${line}`));
  if (!current) return out.push('', 'All roadmap tasks are ticked.');

  out.push('', `## Current milestone: ${current.title} (${current.file})`, 'Next open tasks:');
  out.push(...current.open.slice(0, 6).map((task) => `- ${task}`));
  if (current.open.length > 6) out.push(`- … ${current.open.length - 6} more`);
}

function progressNow() {
  const file = path.join(root, 'PROGRESS.md');
  out.push('', '## PROGRESS.md — Jetzt');
  if (!existsSync(file)) return out.push('PROGRESS.md is missing.');
  const lines = readFileSync(file, 'utf8').split('\n');
  const start = lines.findIndex((line) => /^## Jetzt\b/.test(line));
  if (start === -1) return out.push('(no section "## Jetzt" in PROGRESS.md)');
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^## /.test(line));
  const section = (end === -1 ? rest : rest.slice(0, end)).join('\n').trim();
  out.push(section ? section.split('\n').slice(0, 30).join('\n') : '(section "Jetzt" is empty)');
}

function gitSummary() {
  out.push('', '## Git');
  const status = spawnSync('git', ['status', '--short'], { cwd: root, encoding: 'utf8' });
  if (status.status !== 0) return out.push('Not a git repository yet.');
  const lines = status.stdout.trim().split('\n').filter(Boolean);
  out.push(lines.length === 0 ? 'Working tree clean.' : `${lines.length} changed file(s):`);
  out.push(...lines.slice(0, 15));
  if (lines.length > 15) out.push(`… ${lines.length - 15} more`);
  const log = spawnSync('git', ['log', '--oneline', '-5'], { cwd: root, encoding: 'utf8' });
  if (log.status === 0 && log.stdout.trim()) out.push('', 'Last commits:', log.stdout.trim());
}

try {
  milestoneStatus();
  progressNow();
  gitSummary();
} catch (error) {
  out.push(`status.mjs could not read everything: ${error instanceof Error ? error.message : String(error)}`);
}
process.stdout.write(`${out.join('\n')}\n`);
