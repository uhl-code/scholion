import {
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  listWorkspacePackages,
  packagesWithoutLicense,
  readWorkspaceConfig,
  REPO_ROOT,
} from './workspace.ts';

const packages = listWorkspacePackages();
const appsAndPackages = packages.filter(({ dir }) => /^(apps|packages)\//.test(dir));

/** Commands of a script line that turbo runs without the telemetry switch in front of them. */
function turboCallsWithTelemetry(script: string): string[] {
  return script
    .split(/&&|\|\||[;|]/)
    .map((command) => command.trim())
    .filter((command) => /\bturbo\b/.test(command))
    .filter((command) => !command.startsWith('TURBO_TELEMETRY_DISABLED=1 '));
}

describe('the root configuration', () => {
  it('M00-03 every root script that runs turbo switches its telemetry off', () => {
    const scripts = packages.find(({ dir }) => dir === '.')?.manifest['scripts'];
    expect(scripts).toBeTypeOf('object');
    const offenders = Object.entries(scripts as Record<string, unknown>)
      .filter(([, script]) => typeof script === 'string' && turboCallsWithTelemetry(script).length)
      .map(([name]) => name);
    expect(offenders).toEqual([]);
  });

  it('M00-03 the telemetry check finds turbo in every part of a script line', () => {
    expect(turboCallsWithTelemetry('TURBO_TELEMETRY_DISABLED=1 turbo run build')).toEqual([]);
    expect(turboCallsWithTelemetry('turbo')).toEqual(['turbo']);
    expect(turboCallsWithTelemetry('TURBO_TELEMETRY_DISABLED=1 tsc && turbo run b')).toEqual([
      'turbo run b',
    ]);
    expect(turboCallsWithTelemetry('vite; turbo run a | cat')).toEqual(['turbo run a']);
  });

  it('M00-05a no package in the lockfile carries others that no check would see', () => {
    // An archive with packages inside; licence check, release age and audit read lockfile entries.
    const lockfile = readFileSync(path.join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8');
    expect(lockfile).toContain('packages:');
    expect(lockfile).not.toMatch(/^\s+(?:bundledDependencies|bundleDependencies):/m);
  });

  it('M00-03 the supply-chain settings stay in place', () => {
    const config = readWorkspaceConfig();
    expect(config).toMatchObject({
      strictDepBuilds: true,
      minimumReleaseAgeIgnoreMissingTime: false,
      trustPolicy: 'no-downgrade',
      shellEmulator: true,
    });
    expect(config['allowBuilds']).toBeTypeOf('object');
    expect(config['minimumReleaseAge']).toBeGreaterThanOrEqual(3 * 24 * 60);
    expect(config['dangerouslyAllowAllBuilds']).not.toBe(true);
    expect(config['trustLockfile']).not.toBe(true);
    expect(config['blockExoticSubdeps']).not.toBe(false);
  });

  it('M00-15d exceptions from the provenance rule name exact, installed versions, never whole packages', () => {
    // `name@1.2.3` or `@scope/name@1.2.3-pre.1`: no range, no `||`, no bare name.
    const exact = /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+@\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
    for (const loose of ['chromium-bidi', 'chromium-bidi@157', 'a@1.0.0 || 2.0.0', 'a@^1.0.0']) {
      expect(loose).not.toMatch(exact);
    }
    const config = readWorkspaceConfig();
    // pnpm would also pass every version older than this many minutes.
    expect(config['trustPolicyIgnoreAfter']).toBeUndefined();
    const excluded: unknown = config['trustPolicyExclude'] ?? [];
    expect(Array.isArray(excluded)).toBe(true);
    // An exception goes once nothing installs its version any more.
    const lockfile = readFileSync(path.join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8');
    for (const entry of excluded as unknown[]) {
      expect(entry).toMatch(exact);
      expect(lockfile, String(entry)).toContain(`\n  ${String(entry)}:`);
    }
  });

  it('M00-03 turbo neither checks for updates nor writes agent instructions', () => {
    const turbo: unknown = JSON.parse(readFileSync(path.join(REPO_ROOT, 'turbo.json'), 'utf8'));
    expect(turbo).toMatchObject({ noUpdateNotifier: true, agentGuidance: false });
  });
});

describe('the workspace of this repository', () => {
  it('M00-03 the checks see the root, the apps, the packages and the scripts', () => {
    expect(packages.map(({ dir }) => dir)).toEqual(
      expect.arrayContaining(['.', 'apps/mcp', 'apps/web', 'packages/core', 'scripts']),
    );
  });

  it('M00-03 every workspace package declares MPL-2.0', () => {
    expect(packagesWithoutLicense()).toEqual([]);
  });

  it('M00-03 every workspace package is a private ES module', () => {
    const offenders = packages
      .filter(({ manifest }) => manifest['private'] !== true || manifest['type'] !== 'module')
      .map(({ dir }) => dir);
    expect(offenders).toEqual([]);
  });

  it('M00-03 every app and package has an entry point and a smoke test', () => {
    const missing = appsAndPackages.flatMap(({ dir }) => {
      const absolute = path.join(REPO_ROOT, dir);
      const problems: string[] = [];
      if (!existsSync(path.join(absolute, 'src', 'index.ts'))) {
        problems.push(`${dir}: src/index.ts`);
      }
      if (globSync(['src/**/*.test.ts', 'config/**/*.test.ts'], { cwd: absolute }).length === 0) {
        problems.push(`${dir}: no *.test.ts`);
      }
      return problems;
    });
    expect(missing).toEqual([]);
  });

  it('M00-03a every app, package and the scripts lint with warnings as failures', () => {
    const offenders = packages
      .filter(({ dir }) => dir !== '.')
      .filter(({ manifest }) => {
        const scripts = manifest['scripts'];
        const lint = typeof scripts === 'object' && scripts !== null && 'lint' in scripts;
        return !lint || scripts.lint !== 'eslint --max-warnings 0 .';
      })
      .map(({ dir }) => dir);
    expect(offenders).toEqual([]);
  });

  it('M00-13 test-utils is never a production dependency', () => {
    // The licence check counts its dependencies as development tools (architecture.md).
    const offenders = packages
      .filter(({ manifest }) =>
        ['dependencies', 'optionalDependencies', 'peerDependencies'].some((field) => {
          const deps = manifest[field];
          return typeof deps === 'object' && deps !== null && '@scholion/test-utils' in deps;
        }),
      )
      .map(({ dir }) => dir);
    expect(offenders).toEqual([]);
  });

  it('M00-03 every library package exports its TypeScript entry point', () => {
    // Subpath exports are allowed, but only as TypeScript source (`@scholion/test-utils/engines`)
    // or as a stylesheet under its own name (`@scholion/ui/tokens.css`), and the two files of data that
    // stand beside `src/`: the source of the design tokens and the list of the libraries inside Loro.
    const offenders = appsAndPackages
      .filter(({ dir }) => dir.startsWith('packages/'))
      .filter(({ manifest }) => {
        const exports = manifest['exports'];
        if (typeof exports !== 'object' || exports === null) return true;
        const targets = Object.entries(exports);
        return (
          !targets.some(([key, target]) => key === '.' && target === './src/index.ts') ||
          !targets.every(
            ([key, target]) =>
              typeof target === 'string' &&
              ((/^\.(\/[a-z][\w-]*)*$/.test(key) && /^\.\/src\/[\w/-]+\.ts$/.test(target)) ||
                (/^\.\/[a-z][\w-]*\.css$/.test(key) && target === `./src/${key.slice(2)}`) ||
                (['./tokens.json', './loro-crates.json'].includes(key) && target === key)),
          )
        );
      })
      .map(({ dir }) => dir);
    expect(offenders).toEqual([]);
  });
});

describe('the licence check', () => {
  let root: string | undefined;

  afterEach(() => {
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
    root = undefined;
  });

  function fixtureWorkspace(manifests: Record<string, Record<string, unknown>>): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'scholion-workspace-'));
    writeFileSync(path.join(dir, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n');
    for (const [packageDir, manifest] of Object.entries(manifests)) {
      mkdirSync(path.join(dir, packageDir), { recursive: true });
      writeFileSync(path.join(dir, packageDir, 'package.json'), JSON.stringify(manifest));
    }
    return dir;
  }

  it('M00-03 reports every package whose licence is missing or different', () => {
    root = fixtureWorkspace({
      '.': {},
      'packages/a': { license: 'MPL-2.0' },
      'packages/b': { license: 'MIT' },
      'packages/c': {},
    });
    expect(packagesWithoutLicense(root)).toEqual(['.', 'packages/b', 'packages/c']);
  });
});
