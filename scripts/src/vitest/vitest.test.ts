import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { listWorkspacePackages, REPO_ROOT, type WorkspacePackage } from '../workspace.ts';
import { expectedScript, projectsOf, testGaps } from './projects.ts';
import { fastCheckSettings } from './settings.ts';

describe('the test projects', () => {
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

  it('M00-13 the shared configuration has the four projects and their setup files', async () => {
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
    const setupFiles = projects.flatMap((project) => [
      ...[project.setupFiles ?? []].flat(),
      ...[project.globalSetup ?? []].flat(),
    ]);
    expect(setupFiles).toHaveLength(3);
    expect(setupFiles.filter((file) => !existsSync(file))).toEqual([]);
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
});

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
