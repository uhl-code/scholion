import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../workspace.ts';
import { checkLicences, formatProblems } from './check.ts';
import { offline, problemsOf, removeFixtures } from './fixture.ts';
import { readLockfile } from './lockfile.ts';
import {
  LICENCE_EXCEPTIONS,
  LICENCE_POLICY,
  parseLicenceExceptions,
  parseLicenceTable,
} from './policy.ts';

afterAll(removeFixtures);

describe('the licence check', () => {
  it('M00-03c rejects a GPL dependency', async () => {
    const problems = await problemsOf({
      importers: { 'packages/core': { dependencies: ['ok@1.0.0'] } },
      packages: {
        'ok@1.0.0': { license: 'MIT', dependencies: ['gpl-lib@2.0.0'] },
        'gpl-lib@2.0.0': { license: 'GPL-3.0-only' },
      },
    });
    expect(problems).toEqual([
      {
        id: 'gpl-lib@2.0.0',
        scope: 'app',
        via: ['packages/core', 'ok@1.0.0', 'gpl-lib@2.0.0'],
        kind: 'licence',
        message: 'licence "GPL-3.0-only" is not on the allowlist',
      },
    ]);
    expect(formatProblems(problems)).toContain('app: packages/core → ok@1.0.0 → gpl-lib@2.0.0');
  });

  it('M00-03c rejects GPL, LGPL and AGPL in development tools as well', async () => {
    const problems = await problemsOf({
      importers: { scripts: { devDependencies: ['a@1.0.0', 'b@1.0.0', 'c@1.0.0'] } },
      packages: {
        'a@1.0.0': { license: 'GPL-2.0-or-later' },
        'b@1.0.0': { license: 'LGPL-2.1-only' },
        'c@1.0.0': { license: 'AGPL-3.0-only' },
      },
    });
    expect(problems.map(({ id, scope, kind }) => `${id} ${String(scope)} ${kind}`)).toEqual([
      'a@1.0.0 tools licence',
      'b@1.0.0 tools licence',
      'c@1.0.0 tools licence',
    ]);
  });

  it('M00-03c accepts every licence the policy allows in the app', async () => {
    const appLicences = LICENCE_POLICY.filter(({ scope }) => scope === 'app');
    const packages = Object.fromEntries(
      appLicences.map(({ id }, index) => [`lib-${String(index)}@1.0.0`, { license: id }]),
    );
    expect(
      await problemsOf({
        importers: { 'apps/web': { dependencies: Object.keys(packages) } },
        packages,
      }),
    ).toEqual([]);
  });

  it('M00-03c allows BlueOak-1.0.0, CC0-1.0 and CC-BY-4.0 in development tools only', async () => {
    const packages = {
      'blueoak@1.0.0': { license: 'BlueOak-1.0.0' },
      'cc0@1.0.0': { license: 'CC0-1.0' },
      'ccby@1.0.0': { license: 'CC-BY-4.0' },
    };
    expect(
      await problemsOf({
        importers: { scripts: { devDependencies: Object.keys(packages) } },
        packages,
      }),
    ).toEqual([]);
    const inApp = await problemsOf({
      importers: { 'apps/mcp': { dependencies: Object.keys(packages) } },
      packages,
    });
    expect(inApp.map(({ message }) => message)).toEqual([
      'licence "BlueOak-1.0.0" is allowed in development tools only, but production code reaches it',
      'licence "CC0-1.0" is allowed in development tools only, but production code reaches it',
      'licence "CC-BY-4.0" is allowed in development tools only, but production code reaches it',
    ]);
  });

  it('M00-13 counts the dependencies of test-utils as development tools', async () => {
    const problems = await problemsOf({
      importers: {
        'packages/test-utils': { dependencies: ['runner@1.0.0'] },
        'packages/core': { dependencies: ['shared@1.0.0'] },
      },
      packages: {
        'runner@1.0.0': { license: 'MIT', dependencies: ['cc0@1.0.0', 'shared@1.0.0'] },
        'cc0@1.0.0': { license: 'CC0-1.0' },
        'shared@1.0.0': { license: 'CC-BY-4.0' },
      },
    });
    // Reached only from test-utils: a development tool. Reached from core as well: the app.
    expect(problems.map(({ id, scope, via }) => [id, scope, via.join(' → ')])).toEqual([
      ['shared@1.0.0', 'app', 'packages/core → shared@1.0.0'],
    ]);
  });

  it('M00-03c counts a package as app when production code reaches it by any path', async () => {
    const problems = await problemsOf({
      importers: {
        '.': { devDependencies: ['data@1.0.0'] },
        'packages/ui': { dependencies: ['widget@1.0.0'] },
      },
      packages: {
        'widget@1.0.0': { license: 'MIT', optionalDependencies: ['data@1.0.0'] },
        'data@1.0.0': { license: 'CC-BY-4.0' },
      },
    });
    expect(problems.map(({ id, scope, via }) => [id, scope, via.join(' → ')])).toEqual([
      ['data@1.0.0', 'app', 'packages/ui → widget@1.0.0 → data@1.0.0'],
    ]);
  });

  it('M00-03c follows peer suffixes, npm aliases and workspace links', () => {
    const lockfile = `lockfileVersion: '9.0'
importers:
  apps/web:
    dependencies:
      '@scholion/core': {specifier: 'workspace:*', version: link:../../packages/core}
  packages/core:
    dependencies:
      renamed: {specifier: 'npm:@scope/real@^2', version: '@scope/real@2.0.0(peer@1.0.0)'}
packages:
  '@scope/real@2.0.0': {resolution: {integrity: sha512-real}}
  peer@1.0.0: {resolution: {integrity: sha512-peer}}
snapshots:
  '@scope/real@2.0.0(peer@1.0.0)':
    dependencies:
      peer: 1.0.0
  peer@1.0.0: {}
`;
    const packages = readLockfile(lockfile);
    expect(packages.map(({ id, scope, via }) => [id, scope, via.join(' → ')])).toEqual([
      ['@scope/real@2.0.0', 'app', 'packages/core → @scope/real@2.0.0'],
      ['peer@1.0.0', 'app', 'packages/core → @scope/real@2.0.0 → peer@1.0.0'],
    ]);
  });

  it('M00-03c walks every peer variant, so production code cannot hide behind the first', () => {
    // Both variants of widget are reached from packages/ui; only the second one needs data, which
    // scripts also lists. Walking by package instead of by snapshot would stop at the second
    // variant and leave data a development tool.
    const lockfile = `lockfileVersion: '9.0'
importers:
  packages/ui:
    dependencies:
      first: {specifier: 1.0.0, version: 1.0.0}
      second: {specifier: 1.0.0, version: 1.0.0}
  scripts:
    devDependencies:
      data: {specifier: 1.0.0, version: 1.0.0}
packages:
  first@1.0.0: {resolution: {integrity: sha512-first}}
  second@1.0.0: {resolution: {integrity: sha512-second}}
  widget@1.0.0: {resolution: {integrity: sha512-widget}}
  peer-a@1.0.0: {resolution: {integrity: sha512-peer-a}}
  peer-b@1.0.0: {resolution: {integrity: sha512-peer-b}}
  data@1.0.0: {resolution: {integrity: sha512-data}}
snapshots:
  first@1.0.0:
    dependencies: {widget: 1.0.0(peer-a@1.0.0), peer-a: 1.0.0}
  second@1.0.0:
    dependencies: {widget: 1.0.0(peer-b@1.0.0), peer-b: 1.0.0}
  widget@1.0.0(peer-a@1.0.0):
    dependencies: {peer-a: 1.0.0}
  widget@1.0.0(peer-b@1.0.0):
    dependencies: {peer-b: 1.0.0, data: 1.0.0}
  peer-a@1.0.0: {}
  peer-b@1.0.0: {}
  data@1.0.0: {}
`;
    const data = readLockfile(lockfile).find(({ id }) => id === 'data@1.0.0');
    expect(data?.scope).toBe('app');
    expect(data?.via).toEqual(['packages/ui', 'second@1.0.0', 'widget@1.0.0', 'data@1.0.0']);
  });

  it('M00-03c reads both documents of a pnpm 12 lockfile, the package manager included', () => {
    const lockfile = `---
lockfileVersion: '9.0'
importers:
  .:
    configDependencies: {}
    packageManagerDependencies:
      pnpm: {specifier: 12.0.0, version: 12.0.0}
packages:
  pnpm@12.0.0: {resolution: {integrity: sha512-pnpm}}
  '@pnpm/exe.win32-x64@12.0.0': {resolution: {integrity: sha512-exe}, os: [win32], cpu: [x64]}
snapshots:
  pnpm@12.0.0:
    optionalDependencies:
      '@pnpm/exe.win32-x64': 12.0.0
  '@pnpm/exe.win32-x64@12.0.0': {optional: true}
---
lockfileVersion: '9.0'
importers:
  apps/web:
    dependencies:
      lib: {specifier: 1.0.0, version: 1.0.0}
packages:
  lib@1.0.0: {resolution: {integrity: sha512-lib}}
snapshots:
  lib@1.0.0: {}
`;
    expect(
      readLockfile(lockfile).map(({ id, scope, integrity }) => [id, scope, integrity]),
    ).toEqual([
      ['@pnpm/exe.win32-x64@12.0.0', 'tools', 'sha512-exe'],
      ['lib@1.0.0', 'app', 'sha512-lib'],
      ['pnpm@12.0.0', 'tools', 'sha512-pnpm'],
    ]);
  });

  it('M00-03c rejects an exception after WITH that has not been reviewed', async () => {
    const problems = await problemsOf({
      importers: { 'apps/web': { dependencies: ['a@1.0.0', 'b@1.0.0'] } },
      packages: {
        'a@1.0.0': { license: 'Apache-2.0 WITH Commons-Clause' },
        'b@1.0.0': { license: 'Apache-2.0 WITH LLVM-exception' },
      },
    });
    expect(problems.map(({ id, message }) => `${id}: ${message}`)).toEqual([
      'a@1.0.0: licence "Apache-2.0 WITH Commons-Clause" is not on the allowlist: the exception "Commons-Clause" has not been reviewed',
    ]);
  });

  it('M00-03c rejects a missing licence, UNLICENSED, SEE LICENSE IN and non-SPDX text', async () => {
    const problems = await problemsOf({
      importers: { scripts: { devDependencies: ['a@1.0.0', 'b@1.0.0', 'c@1.0.0', 'd@1.0.0'] } },
      packages: {
        'a@1.0.0': {},
        'b@1.0.0': { license: 'UNLICENSED' },
        'c@1.0.0': { license: 'SEE LICENSE IN LICENSE.txt' },
        'd@1.0.0': { license: 'Apache License, Version 2.0' },
      },
    });
    expect(problems.map(({ message }) => message)).toEqual([
      'declares no licence',
      'licence "UNLICENSED": its author grants no licence',
      'licence "SEE LICENSE IN LICENSE.txt" points to a file instead of naming an SPDX licence',
      'licence "Apache License, Version 2.0" is not an SPDX expression (unexpected "License,")',
    ]);
  });

  it('M00-03c reads the deprecated licence forms and needs every listed licence', async () => {
    const problems = await problemsOf({
      importers: {
        scripts: {
          devDependencies: ['a@1.0.0', 'b@1.0.0', 'c@1.0.0', 'd@1.0.0', 'e@1.0.0', 'f@1.0.0'],
        },
      },
      packages: {
        'a@1.0.0': { license: { type: 'MIT', url: 'https://example.org' } },
        'b@1.0.0': { licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] },
        'c@1.0.0': { licenses: [{ type: 'MIT' }, { type: 'GPL-2.0-only' }] },
        'd@1.0.0': { licenses: 'MIT' },
        'e@1.0.0': { license: 42 },
        // An entry must not reach into its neighbour: "(GPL) AND (MIT) OR (MIT)" would pass.
        'f@1.0.0': { licenses: [{ type: 'GPL-3.0-only' }, { type: 'MIT) OR (MIT' }] },
      },
    });
    expect(problems.map(({ id, message }) => `${id}: ${message}`)).toEqual([
      'c@1.0.0: licence "(MIT) AND (GPL-2.0-only)" is not on the allowlist',
      'd@1.0.0: the "licenses" field has a shape the check does not know',
      'e@1.0.0: the "license" field has a shape the check does not know',
      'f@1.0.0: licence "MIT) OR (MIT" is not an SPDX expression (unexpected ")")',
    ]);
  });

  it('M00-03c reports a lockfile entry that no workspace package reaches', async () => {
    const problems = await problemsOf({
      importers: { scripts: { devDependencies: ['used@1.0.0'] } },
      packages: { 'used@1.0.0': { license: 'MIT' }, 'stray@1.0.0': { license: 'MIT' } },
    });
    expect(problems.map(({ id, kind }) => `${id} ${kind}`)).toEqual(['stray@1.0.0 unused']);
  });

  it.each([
    [
      'another lockfile version',
      "lockfileVersion: '6.0'\n",
      'shape the licence check does not know',
    ],
    ['invalid YAML', "lockfileVersion: '9.0'\npackages: [\n", 'not valid YAML'],
    ['an empty file', '', 'is empty'],
    [
      'a dependency without a snapshot',
      "lockfileVersion: '9.0'\nimporters:\n  scripts:\n    devDependencies:\n      a: {specifier: 1.0.0, version: 1.0.0}\npackages:\n  a@1.0.0: {resolution: {integrity: sha512-a}}\n",
      'has no snapshot',
    ],
    [
      'a dependency without a package entry',
      "lockfileVersion: '9.0'\nimporters:\n  scripts:\n    devDependencies:\n      a: {specifier: 1.0.0, version: 1.0.0}\n",
      'has no entry under packages',
    ],
  ])('M00-03c refuses %s instead of guessing', (_what, lockfile, expected) => {
    expect(() => readLockfile(lockfile)).toThrow(expected);
  });
});

describe('the licence check on this repository', () => {
  it('M00-03c the licence table and exceptions in architecture.md equal the policy', () => {
    const markdown = readFileSync(path.join(REPO_ROOT, 'docs/tech/architecture.md'), 'utf8');
    expect(parseLicenceTable(markdown)).toEqual(LICENCE_POLICY);
    expect(parseLicenceExceptions(markdown)).toEqual(LICENCE_EXCEPTIONS);
  });

  it('M00-03c every lockfile entry is used and every installed package is allowed', async () => {
    const report = await checkLicences({ fetch: offline, cacheFile: null });
    expect(report.packages).toBeGreaterThan(0);
    // Without network only the packages for other platforms stay unchecked; `pnpm licenses:check`
    // reads them from the registry.
    expect(report.problems.filter(({ kind }) => kind !== 'lookup')).toEqual([]);
    expect(report.problems).toHaveLength(report.fromRegistry);
  });
});
