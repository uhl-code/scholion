import { spawnSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sectionLines, tableRows } from './markdown.ts';
import { listWorkspacePackages, REPO_ROOT } from './workspace.ts';

const rootManifest = listWorkspacePackages().find(({ dir }) => dir === '.')?.manifest;
const scripts: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(rootManifest?.['scripts'] ?? {}).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  ),
);

const PLACEHOLDER = /^node scripts\/src\/later\.ts (\S+) (\S+)$/;

/** The `pnpm <script>` commands in the first column of the command table in AGENTS.md. */
function documentedScripts(): string[] {
  const agents = readFileSync(path.join(REPO_ROOT, 'AGENTS.md'), 'utf8');
  return tableRows(sectionLines(agents, '## Commands', 'AGENTS.md'))
    .flatMap(([command]) => [...(command ?? '').matchAll(/`pnpm ([a-z][\w:-]*)/g)])
    .map(([, name]) => name ?? '')
    .filter((name) => name !== 'install');
}

/** The task IDs whose checkbox in docs/roadmap/ is still empty. */
function openTasks(): Set<string> {
  const roadmap = globSync('docs/roadmap/M*.md', { cwd: REPO_ROOT })
    .map((file) => readFileSync(path.join(REPO_ROOT, file), 'utf8'))
    .join('\n');
  return new Set(
    [...roadmap.matchAll(/^- \[ \] \*\*(M\d{2}-\d{2}[a-z]?) /gm)].map(([, id]) => id ?? ''),
  );
}

describe('the root commands', () => {
  it('M00-04 the AGENTS.md command table lists every root script and nothing else', () => {
    expect(documentedScripts().sort()).toEqual(Object.keys(scripts).sort());
  });

  it('M00-04 the gates, the bundle budget and the browser tests (M00-13) are root scripts', () => {
    expect(scripts['verify:fast']).toMatch(/turbo run typecheck lint test /);
    for (const step of [
      'test:prop',
      'test:browser',
      'depcruise',
      'licenses:check',
      'budgets:check',
    ]) {
      expect(scripts['verify']).toContain(`pnpm -s ${step}`);
    }
    expect(scripts['verify']).toMatch(/turbo run typecheck lint test build /);
  });

  it('M00-04 a placeholder script names a task that is still open', () => {
    const placeholders = Object.entries(scripts).flatMap(([name, script]) => {
      const task = PLACEHOLDER.exec(script)?.[1];
      return task === undefined ? [] : [{ name, task }];
    });
    const open = openTasks();
    expect(open.size).toBeGreaterThan(0);
    expect(placeholders.filter(({ task }) => !open.has(task))).toEqual([]);
  });

  it('M00-04 a placeholder says which task brings its tool, and succeeds', () => {
    const run = spawnSync(
      process.execPath,
      ['scripts/src/later.ts', 'M00-13', 'Playwright', '--project', 'chromium-phone'],
      { cwd: REPO_ROOT, encoding: 'utf8', env: { ...process.env, npm_lifecycle_event: 'e2e' } },
    );
    expect(run.status).toBe(0);
    expect(run.stdout).toBe('pnpm e2e: Playwright arrives with M00-13; nothing to run yet.\n');

    const misuse = spawnSync(process.execPath, ['scripts/src/later.ts', 'soon'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(misuse.status).not.toBe(0);
    expect(misuse.stderr).toContain('usage: node scripts/src/later.ts');
  });
});
