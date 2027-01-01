import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type AfterRunPlugin, LOOPBACK_BYPASS } from '@scholion/test-utils/network';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { listWorkspacePackages, REPO_ROOT, type WorkspacePackage } from '../workspace.ts';
import { browserProfiles, PROFILE_FOLDER } from './profiles.ts';
import { expectedScript, filesOf, IGNORED, projectsOf, testGaps } from './projects.ts';
import { fastCheckSettings, fixtureRun, propertyTimeout, TEST_TIMEOUT } from './settings.ts';

describe('the test projects', () => {
  // Loads Vite's plugins and Playwright, which on a busy machine takes longer than one test may.
  beforeAll(async () => {
    await import('./config.ts');
  }, 60_000);

  it('M00-13 every test file runs in a project of its package', () => {
    const packages = listWorkspacePackages().filter(({ dir }) => dir !== '.');
    expect(packages.length).toBeGreaterThan(10);
    expect(packages.flatMap((pkg) => testGaps(REPO_ROOT, pkg))).toEqual([]);
  });

  it('M00-13 the file name chooses the project', () => {
    expect(projectsOf('src/outline.test.ts')).toEqual(['unit']);
    expect(projectsOf('config/app-name.test.ts')).toEqual(['unit']);
    expect(projectsOf('src/ledger.prop.test.ts')).toEqual(['prop']);
    expect(projectsOf('src/button.test.tsx')).toEqual(['component']);
    expect(projectsOf('src/opfs.browser.test.ts')).toEqual(['browser']);
    expect(projectsOf('src/dialog.browser.test.tsx')).toEqual(['browser']);
    expect(projectsOf('src/outline.spec.ts')).toEqual([]);
    expect(projectsOf('src/outline.test.js')).toEqual([]);
  });

  it('M00-13, M00-13d, M00-13e the shared configuration has the four projects and their setup files, the network guard first', async () => {
    const { default: config } = await import('./config.ts');
    const projects = (config.test?.projects ?? []).flatMap((project) =>
      typeof project === 'object' && 'test' in project ? [project.test] : [],
    );
    expect(projects.map((project) => [project.name, project.environment])).toEqual([
      ['unit', 'node'],
      ['prop', 'node'],
      ['component', 'happy-dom'],
      ['browser', undefined],
    ]);
    const setup = projects.map((project) => [
      project.name,
      [project.setupFiles ?? []].flat().map((file) => path.basename(file)),
      [project.globalSetup ?? []].flat().map((file) => path.basename(file)),
    ]);
    // The network guard comes first in every project, so that its after-hooks run last.
    expect(setup).toEqual([
      ['unit', ['network-setup.ts'], []],
      ['prop', ['network-setup.ts', 'property-setup.ts'], []],
      ['component', ['network-setup.ts', 'component-setup.ts'], []],
      ['browser', ['network-browser-setup.ts'], ['engine-notice.ts']],
    ]);
    expect(config.test?.sequence?.hooks).toBe('stack');
    const files = projects.flatMap((project) => [
      ...[project.setupFiles ?? []].flat(),
      ...[project.globalSetup ?? []].flat(),
    ]);
    expect(files.filter((file) => !existsSync(file))).toEqual([]);
  });

  it('M00-13 every project gives a test the same time before it counts as hung, a property its own', async () => {
    const { default: config } = await import('./config.ts');
    const limits = (config.test?.projects ?? []).flatMap((project) =>
      typeof project === 'object' && 'test' in project
        ? [[project.extends, project.test.name, project.test.testTimeout]]
        : [],
    );
    expect(config.test?.testTimeout).toBe(TEST_TIMEOUT);
    expect(limits).toEqual([
      [true, 'unit', undefined],
      [true, 'prop', propertyTimeout(fastCheckSettings(process.env))],
      [true, 'component', undefined],
      [true, 'browser', undefined],
    ]);
  });

  it('M00-13d SCHOLION_VITEST_FIXTURES=1 swaps the tests for the fixtures named like them', () => {
    expect(filesOf('unit', 'tests').include).toEqual(['**/*.test.ts']);
    expect(filesOf('unit', 'fixtures')).toEqual({
      include: ['**/*.fixture.ts'],
      exclude: [...IGNORED, '**/*.prop.fixture.ts', '**/*.browser.fixture.ts'],
    });
    expect(filesOf('browser', 'fixtures').include).toEqual([
      '**/*.browser.fixture.ts',
      '**/*.browser.fixture.tsx',
    ]);
    expect(fixtureRun({})).toBe(false);
    expect(fixtureRun({ SCHOLION_VITEST_FIXTURES: '' })).toBe(false);
    expect(fixtureRun({ SCHOLION_VITEST_FIXTURES: '0' })).toBe(false);
    expect(fixtureRun({ SCHOLION_VITEST_FIXTURES: '1' })).toBe(true);
    expect(() => fixtureRun({ SCHOLION_VITEST_FIXTURES: 'yes' })).toThrow(
      'SCHOLION_VITEST_FIXTURES must be 0 or 1, not "yes".',
    );
  });

  it('M00-13 the browser test server stays headless, on loopback and without the Vitest UI', async () => {
    // The UI page loads Google Fonts, and a host setting would open the server to the network
    // (docs/tech/security-privacy-legal.md#supply-chain).
    const { default: config } = await import('./config.ts');
    expect(config.test?.ui).toBeUndefined();
    expect(config.test?.api).toBeUndefined();
    expect(config.server?.host).toBeUndefined();
    const browser = (config.test?.projects ?? []).flatMap((project) =>
      typeof project === 'object' && 'test' in project && project.test.browser !== undefined
        ? [project.test.browser]
        : [],
    );
    expect(browser).toHaveLength(1);
    expect(browser[0]).toMatchObject({ enabled: true, headless: true, screenshotFailures: false });
    expect(browser[0]?.ui).toBeUndefined();
  });

  it("M00-13e requests that no test can report fail the run: Vitest's main process and the browsers' traps after the last test", async () => {
    const { default: config } = await import('./config.ts');
    const names = (config.plugins ?? [])
      .flat()
      .map((plugin) =>
        typeof plugin === 'object' && plugin !== null && 'name' in plugin ? plugin.name : undefined,
      );
    // Besides the tools that compile messages and styles, the guard and nothing else.
    const tools = /^(?:vite-plugin-lingui-|@tailwindcss\/vite:)/;
    expect(names.filter((name) => name === undefined || !tools.test(name))).toEqual([
      'scholion:network-guard-after-run',
    ]);
  });

  it('M00-13e every browser instance runs behind a trap of its own, its test files one after another', async () => {
    const { enginesHere } = await import('@scholion/test-utils/engines');
    const instances = await browserInstances();
    expect(instances.map(({ engine }) => engine)).toEqual(enginesHere().engines);
    expect(instances.map(({ fileParallelism }) => fileParallelism)).toEqual(
      instances.map(() => false),
    );
    const proxies = instances.map(({ proxy }) => proxy);
    expect(proxies.every((server) => /^http:\/\/127\.0\.0\.1:\d+$/.test(server))).toBe(true);
    expect(new Set(proxies).size).toBe(proxies.length);
  });

  it('M00-14 every browser instance gets a fresh persistent profile of its own inside the package, so WebKit offers the origin private file system', async () => {
    const instances = await browserInstances();
    const folder = path.join(process.cwd(), PROFILE_FOLDER);
    for (const { engine, profile } of instances) {
      expect(path.dirname(profile)).toBe(folder);
      expect(path.basename(profile)).toMatch(new RegExp(`^${engine}-[0-9a-f-]{36}$`));
    }
    expect(new Set(instances.map(({ profile }) => profile)).size).toBe(instances.length);
  });

  // Last in this file: it closes the configuration's traps.
  it("M00-13e a request that reaches a browser's trap after the last test fails the run", async () => {
    const { default: config } = await import('./config.ts');
    const plugin = (config.plugins ?? []).flat().find(isAfterRunPlugin);
    const handlers: (() => Promise<void>)[] = [];
    plugin?.configureVitest({
      vitest: {
        onClose: (handler) => {
          handlers.push(handler);
        },
      },
    });
    expect(handlers).toHaveLength(1);

    const [first] = await browserInstances();
    expect(first).toBeDefined();
    if (first === undefined) return;
    // What a page would send through its proxy while Vitest closes it.
    const { hostname, port } = new URL(first.proxy);
    await new Promise<void>((resolve, reject) => {
      get({ host: hostname, port, path: 'http://192.0.2.1/after-the-last-test' }, (response) => {
        response.resume();
        resolve();
      }).on('error', reject);
    });
    await expect(handlers[0]?.()).rejects.toThrow(
      [
        'Network guard: after the last test of a browser, 1 request(s) went to an address outside loopback and were stopped. Tests use recorded responses, never the network (docs/tech/quality.md):',
        `  ${first.engine}: GET http://192.0.2.1/after-the-last-test`,
      ].join('\n'),
    );
  });
});

/** The browser instances of the shared configuration: engine, file parallelism, trap address. */
async function browserInstances(): Promise<
  { engine: string; fileParallelism: boolean | undefined; proxy: string; profile: string }[]
> {
  const { default: config } = await import('./config.ts');
  const launch = z.object({
    launchOptions: z.object({
      proxy: z.object({ server: z.string(), bypass: z.literal(LOOPBACK_BYPASS) }),
    }),
    persistentContext: z.string(),
  });
  return (config.test?.projects ?? [])
    .flatMap((project) =>
      typeof project === 'object' && 'test' in project
        ? (project.test.browser?.instances ?? [])
        : [],
    )
    .map((instance) => {
      const options = launch.parse(instance.provider?.options);
      return {
        engine: instance.browser,
        fileParallelism: instance.fileParallelism,
        proxy: options.launchOptions.proxy.server,
        profile: options.persistentContext,
      };
    });
}

function isAfterRunPlugin(plugin: unknown): plugin is AfterRunPlugin {
  return (
    typeof plugin === 'object' &&
    plugin !== null &&
    'name' in plugin &&
    plugin.name === 'scholion:network-guard-after-run' &&
    'configureVitest' in plugin &&
    typeof plugin.configureVitest === 'function'
  );
}

describe('the test-project guard', () => {
  let root = '';
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function fixture(scripts: Record<string, string>, files: string[]): WorkspacePackage {
    root = mkdtempSync(path.join(tmpdir(), 'scholion-vitest-'));
    for (const file of files) {
      mkdirSync(path.dirname(path.join(root, 'packages/demo', file)), { recursive: true });
      writeFileSync(path.join(root, 'packages/demo', file), '');
    }
    return { dir: 'packages/demo', manifest: { scripts } };
  }

  const test = expectedScript('packages/demo', ['unit', 'component']);

  it('M00-13 the guard accepts a package whose scripts run all of its tests', () => {
    expect(test).toBe(
      'vitest run --config ../../scripts/src/vitest/config.ts --project unit --project component',
    );
    const pkg = fixture({ test, 'test:prop': expectedScript('packages/demo', ['prop']) }, [
      'src/a.test.ts',
      'src/b.prop.test.ts',
    ]);
    expect(testGaps(root, pkg)).toEqual([]);
  });

  it('M00-13 the guard reports a property test that no script runs', () => {
    const pkg = fixture({ test }, ['src/a.test.ts', 'src/b.prop.test.ts']);
    expect(testGaps(root, pkg)).toEqual([
      'packages/demo: script "test:prop" must be "vitest run --config ../../scripts/src/vitest/config.ts --project prop"',
    ]);
  });

  it('M00-13 the guard reports a test file that no project takes', () => {
    const pkg = fixture({ test }, ['src/a.test.ts', 'src/b.test.mts']);
    expect(testGaps(root, pkg)).toEqual([
      'packages/demo/src/b.test.mts: no test project takes this file; name it *.test.ts, *.prop.test.ts, *.test.tsx or *.browser.test.ts',
    ]);
  });

  it('M00-13 the guard reports a script without the shared configuration or without files', () => {
    const pkg = fixture({ test: 'vitest run', 'test:browser': 'vitest run --project browser' }, [
      'src/a.test.ts',
    ]);
    expect(testGaps(root, pkg)).toEqual([
      `packages/demo: script "test" must be "${test}"`,
      'packages/demo: script "test:browser" runs a project without test files; remove it',
    ]);
  });
});

describe('the fast-check settings', () => {
  it('M00-13 without FC_NUM_RUNS and FC_SEED fast-check keeps its defaults', () => {
    expect(fastCheckSettings({})).toEqual({});
    expect(fastCheckSettings({ FC_NUM_RUNS: '', FC_SEED: '' })).toEqual({});
  });

  it('M00-13 FC_NUM_RUNS and FC_SEED reach fast-check as numbers', () => {
    expect(fastCheckSettings({ FC_NUM_RUNS: '10000', FC_SEED: '-1819918769' })).toEqual({
      numRuns: 10_000,
      seed: -1_819_918_769,
    });
  });

  it('M00-13 the time limit of a property grows with its runs', () => {
    expect(propertyTimeout({})).toBe(7_000);
    expect(propertyTimeout({ numRuns: 1 })).toBe(5_020);
    expect(propertyTimeout({ numRuns: 10_000 })).toBe(205_000);
  });

  it('M00-13 a malformed FC_NUM_RUNS or FC_SEED stops the run with a clear message', () => {
    for (const runs of ['0', '-5', '1e3', '12.5', 'many']) {
      expect(() => fastCheckSettings({ FC_NUM_RUNS: runs })).toThrow(
        `FC_NUM_RUNS must be a whole number from 1 to 9999999, not "${runs}".`,
      );
    }
    expect(() => fastCheckSettings({ FC_SEED: 'abc' })).toThrow(
      'FC_SEED must be a whole number, not "abc".',
    );
    expect(() => fastCheckSettings({ FC_SEED: '99999999999' })).toThrow(/^FC_SEED must be/);
  });
});

describe('the browser profiles', () => {
  let root = '';
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('M00-14 each run gets new profile folders, and removing them leaves none behind', () => {
    root = mkdtempSync(path.join(tmpdir(), 'scholion-profiles-'));
    const first = browserProfiles(['chromium', 'webkit'], root);
    const second = browserProfiles(['chromium', 'webkit'], root);
    expect(first.folderOf('webkit')).not.toBe(second.folderOf('webkit'));
    for (const engine of ['chromium', 'webkit'] as const) {
      mkdirSync(path.join(first.folderOf(engine), 'Default'), { recursive: true });
    }
    first.remove();
    expect(existsSync(first.folderOf('chromium'))).toBe(false);
    expect(existsSync(first.folderOf('webkit'))).toBe(false);
    expect(() => first.folderOf('firefox')).toThrow('No browser profile for firefox');
  });
});
