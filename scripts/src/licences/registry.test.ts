import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { checkLicences } from './check.ts';
import {
  type Fixture,
  integrityOf,
  offline,
  problemsOf,
  recordedRegistry,
  removeFixtures,
  writeFixture,
} from './fixture.ts';
import { REGISTRY } from './sources.ts';

afterAll(removeFixtures);

describe('the licence check for packages that are not installed', () => {
  it('M00-03c checks binaries for other platforms that are not installed', async () => {
    const fixture: Fixture = {
      importers: { 'apps/web': { devDependencies: ['bundler@1.0.0'] } },
      packages: {
        'bundler@1.0.0': {
          license: 'MIT',
          optionalDependencies: ['@bundler/darwin-arm64@1.0.0', '@bundler/win32-x64@1.0.0'],
        },
        '@bundler/darwin-arm64@1.0.0': { license: 'MIT', installed: false },
        '@bundler/win32-x64@1.0.0': { license: 'GPL-3.0-or-later', installed: false },
      },
    };
    const registry = recordedRegistry(fixture.packages);
    const problems = await problemsOf(fixture, { fetch: registry.fetch });
    expect(problems.map(({ id, message }) => `${id}: ${message}`)).toEqual([
      '@bundler/win32-x64@1.0.0: licence "GPL-3.0-or-later" is not on the allowlist',
    ]);
    expect(registry.urls.sort()).toEqual([
      `${REGISTRY}/@bundler%2fdarwin-arm64/1.0.0`,
      `${REGISTRY}/@bundler%2fwin32-x64/1.0.0`,
    ]);
    // A redirect could lead to any server, so the lookup refuses to follow one.
    expect(registry.requests.map((init) => init?.redirect)).toEqual(['error', 'error']);
  });

  it('M00-03c lets no installed package speak for one that is not installed', async () => {
    const fixture: Fixture = {
      importers: { scripts: { devDependencies: ['tool@1.0.0'] } },
      packages: {
        'tool@1.0.0': { license: 'MIT', optionalDependencies: ['tool-win32@1.0.0'] },
        'tool-win32@1.0.0': { license: 'GPL-3.0-only', installed: false },
      },
    };
    const root = writeFixture(fixture);
    // A folder inside tool's own store entry claims to be the uninstalled binary, with MIT.
    const fake = path.join(root, 'node_modules/.pnpm/tool@1.0.0/node_modules/tool-win32');
    rmSync(fake); // the dependency link pnpm would create in its place
    mkdirSync(fake);
    writeFileSync(
      path.join(fake, 'package.json'),
      JSON.stringify({ name: 'tool-win32', version: '1.0.0', license: 'MIT' }),
    );
    const report = await checkLicences({
      root,
      fetch: recordedRegistry(fixture.packages).fetch,
      cacheFile: null,
    });
    expect(report.problems.map(({ id, message }) => `${id}: ${message}`)).toEqual([
      'tool-win32@1.0.0: licence "GPL-3.0-only" is not on the allowlist',
    ]);
  });

  it('M00-03c stops reading a registry answer that is far too large', async () => {
    const fixture: Fixture = {
      importers: { scripts: { devDependencies: ['native@1.0.0'] } },
      packages: { 'native@1.0.0': { license: 'MIT', installed: false } },
    };
    const huge = `{"name":"native","padding":"${'x'.repeat(1_000_001)}"}`;
    const withLength: typeof fetch = () =>
      Promise.resolve(new Response(huge, { headers: { 'content-length': String(huge.length) } }));
    const streamed: typeof fetch = () => Promise.resolve(new Response(new Blob([huge]).stream()));
    for (const fetch of [withLength, streamed]) {
      const [problem] = await problemsOf(fixture, { fetch });
      expect(problem?.message).toContain('larger than expected');
    }
  });

  it.each([
    ['a different integrity', { dist: { integrity: 'sha512-other' } }, 'different integrity'],
    ['another package', { name: 'other' }, 'does not describe native@1.0.0'],
    ['no dist field', { dist: undefined }, 'does not describe native@1.0.0'],
  ])('M00-03c rejects registry metadata with %s', async (_what, registry, expected) => {
    const problems = await problemsOf({
      importers: { scripts: { devDependencies: ['native@1.0.0'] } },
      packages: { 'native@1.0.0': { license: 'MIT', installed: false, registry } },
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]?.kind).toBe('lookup');
    expect(problems[0]?.message).toContain(expected);
  });

  it('M00-03c fails when the registry cannot be reached or does not know the package', async () => {
    const fixture: Fixture = {
      importers: { scripts: { devDependencies: ['native@1.0.0'] } },
      packages: { 'native@1.0.0': { license: 'MIT', installed: false } },
    };
    const [unreachable] = await problemsOf(fixture, { fetch: offline });
    expect(unreachable?.message).toMatch(
      /could not reach the npm registry.*connect to the internet/,
    );
    const [unknown] = await problemsOf(fixture, { fetch: recordedRegistry({}).fetch });
    expect(unknown?.message).toBe(`the registry answered 404 for ${REGISTRY}/native/1.0.0`);
  });

  it('M00-03c keeps registry answers and uses them offline while the integrity matches', async () => {
    const fixture: Fixture = {
      importers: { scripts: { devDependencies: ['native@1.0.0'] } },
      packages: { 'native@1.0.0': { license: 'MIT', installed: false } },
    };
    const cacheFile = path.join(writeFixture({ packages: {} }), 'cache', 'registry.json');
    expect(await problemsOf(fixture, { cacheFile })).toEqual([]);
    expect(await problemsOf(fixture, { cacheFile, fetch: offline })).toEqual([]);

    // A cached answer for another tarball, or a damaged cache file, is not trusted.
    const cached = JSON.parse(readFileSync(cacheFile, 'utf8')) as {
      entries: Record<string, { integrity: string }>;
    };
    const entry = cached.entries['native@1.0.0'];
    expect(entry?.integrity).toBe(integrityOf('native@1.0.0'));
    if (entry) entry.integrity = 'sha512-other';
    writeFileSync(cacheFile, JSON.stringify(cached));
    expect(await problemsOf(fixture, { cacheFile, fetch: offline })).toHaveLength(1);
    writeFileSync(cacheFile, '{ damaged');
    expect(await problemsOf(fixture, { cacheFile, fetch: offline })).toHaveLength(1);
  });
});
