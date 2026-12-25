import { readFileSync } from 'node:fs';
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

/** The `pnpm <script>` commands in the first column of the command table in AGENTS.md. */
function documentedScripts(): string[] {
  const agents = readFileSync(path.join(REPO_ROOT, 'AGENTS.md'), 'utf8');
  return tableRows(sectionLines(agents, '## Commands', 'AGENTS.md'))
    .flatMap(([command]) => [...(command ?? '').matchAll(/`pnpm ([a-z][\w:-]*)/g)])
    .map(([, name]) => name ?? '')
    .filter((name) => name !== 'install');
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
      'i18n:compile',
      'depcruise',
      'licenses:check',
      'budgets:check',
    ]) {
      expect(scripts['verify']).toContain(`pnpm -s ${step}`);
    }
    expect(scripts['verify']).toMatch(/turbo run typecheck lint test build /);
  });
});
