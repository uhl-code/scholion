import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listWorkspacePackages, REPO_ROOT } from '../workspace.ts';
import { parseDependencyTable } from './architecture-table.ts';
import { checkDependencies, type DependencyViolation, formatViolations } from './check.ts';
import { createDependencyRules, DEPENDENCY_TABLE } from './rules.ts';

// A small workspace in a temporary folder, checked once with the real rules. Each file holds one
// kind of import, so every test reads its own violations without cruising again.
interface FixturePackage {
  readonly dependencies?: readonly string[];
  readonly devDependencies?: readonly string[];
  readonly files: Readonly<Record<string, string>>;
}

const FIXTURE: Readonly<Record<string, FixturePackage>> = {
  'packages/core': {
    // Declared, so that the import resolves and the row rule, not resolution, rejects it.
    dependencies: ['zod', 'left-pad', '@scholion/vault'],
    devDependencies: ['fast-check', '@scholion/test-utils'],
    files: {
      'index.ts': 'export const APP = 1;\nexport type App = number;',
      'testing/index.ts': [
        "export { property } from 'fast-check';",
        "export { fake } from '@scholion/test-utils';",
        "export { APP } from '../index.ts';",
      ].join('\n'),
      'uses-testing.ts': "export { property } from './testing/index.ts';",
      'uses-zod.ts': "export { z } from 'zod';",
      'uses-left-pad.ts': "export { pad } from 'left-pad';",
      'uses-fs.ts': "export { readFileSync } from 'node:fs';",
      'reads-fixture.test.ts': "export { readFileSync } from 'node:fs';",
      'uses-vault.ts': "export { VAULT } from '@scholion/vault';",
    },
  },
  'packages/markdown': {
    dependencies: ['@scholion/core'],
    files: {
      'index.ts': 'export const MARKDOWN = 1;',
      'types-from-core.ts': "import type { App } from '@scholion/core';\nexport type Doc = App;",
      'value-from-core.ts': "export { APP } from '@scholion/core';",
      'value-in-test.test.ts': "export { APP } from '@scholion/core';",
      'testing/index.ts': "export { APP } from '@scholion/core';",
    },
  },
  'packages/crypto': {
    dependencies: ['zod', 'left-pad', 'hash-wasm'],
    files: {
      'index.ts': 'export const CRYPTO = 1;',
      'uses-argon2id.ts': "export { stretch } from './argon2id.ts';",
      'uses-worker.ts': "import './argon2id-worker.ts';",
      'argon2id-worker.ts': "export { stretch } from './argon2id.ts';",
      'argon2id.ts': "export { argon2id as stretch } from 'hash-wasm';",
      'argon2id.test.ts': "export { argon2id } from 'hash-wasm';",
      'uses-hash-wasm.ts': "export { sha256 } from 'hash-wasm';",
      'uses-zod.ts': "export { z } from 'zod';",
      'uses-left-pad.ts': "export { pad } from 'left-pad';",
      'node_modules_shim.ts': "export { pad } from 'left-pad';",
      'uses-config.ts': "export { helper } from '../config/helper.ts';",
      '../config/helper.ts': "export { pad as helper } from 'left-pad';",
    },
  },
  'packages/vault': {
    dependencies: [
      '@scholion/core',
      '@scholion/web',
      '@scholion/scripts',
      '@scholion/lab',
      'react',
      'hash-wasm',
    ],
    devDependencies: ['@scholion/test-utils', 'vitest'],
    files: {
      'index.ts': "export const VAULT = 1;\nexport { view } from './view.ts';",
      'view.ts': "export { view } from 'react';",
      'uses-core.ts': "export { APP } from '@scholion/core';",
      'relative-core.ts': "export { APP } from '../../core/src/index.ts';",
      'uses-hash-wasm.ts': "export { argon2id } from 'hash-wasm';",
      'uses-app.ts': "export { WEB } from '@scholion/web';",
      'uses-scripts.ts': "export { CHECK } from '@scholion/scripts';",
      'uses-lab.ts': "export { LAB } from '@scholion/lab';",
      'uses-test-utils.ts': "export { fake } from '@scholion/test-utils';",
      'uses-core-testing.ts': "export { APP } from '@scholion/core/testing';",
      'core-testing.test.ts': "export { APP } from '@scholion/core/testing';",
      '../config/uses-testing.ts': [
        "export { APP } from '@scholion/core/testing';",
        "export { fake } from '@scholion/test-utils';",
      ].join('\n'),
      'vault.test.ts': "export { fake } from '@scholion/test-utils';\nexport { it } from 'vitest';",
      'uses-a-test.ts': "export { fake } from './vault.test.ts';",
      'uses-vitest.ts': "export { it } from 'vitest';",
      'undeclared.ts': "export { pad } from 'left-pad';",
      'missing.ts': "export { gone } from './does-not-exist.ts';",
      'cycle-a.ts': "import { B } from './cycle-b.ts';\nexport const A = B;",
      'cycle-b.ts': "import { A } from './cycle-a.ts';\nexport const B = () => A;",
      'type-cycle-a.ts': "import type { B } from './type-cycle-b.ts';\nexport type A = B[];",
      'type-cycle-b.ts': "import type { A } from './type-cycle-a.ts';\nexport type B = A | 1;",
    },
  },
  'packages/ai-interop': {
    dependencies: ['@scholion/vault'],
    files: {
      'index.ts': 'export const AI = 1;',
      'types-from-vault.ts': "export type { view } from '@scholion/vault';",
      'value-from-vault.ts': "export { VAULT } from '@scholion/vault';",
    },
  },
  'packages/ui': {
    dependencies: ['@scholion/core', 'react'],
    files: {
      'index.ts': "export { view } from 'react';",
      'uses-core.ts': "export { APP } from '@scholion/core';",
      'worker-url.ts': "export { default } from '@scholion/crypto/argon2id-worker?worker&url';",
      'storage-worker-url.ts':
        "export { default } from '@scholion/vault/storage-worker?worker&url';",
      'core-testing.test.ts': "export { APP } from '@scholion/core/testing';",
    },
  },
  'packages/test-utils': {
    // Declared, so that the import resolves and the row rule, not resolution, rejects it.
    dependencies: ['@scholion/core'],
    files: {
      'index.ts': 'export const fake = 1;',
      'uses-core.ts': "export { APP } from '@scholion/core';",
    },
  },
  'apps/web': {
    dependencies: [
      '@scholion/core',
      '@scholion/ui',
      '@scholion/vault',
      '@scholion/crypto',
      '@scholion/mcp',
      '@scholion/lab',
    ],
    devDependencies: ['@scholion/test-utils', 'vite'],
    files: {
      'uses-worker.ts': "import '@scholion/crypto/argon2id-worker';",
      'worker-url.ts': "export { default } from '@scholion/crypto/argon2id-worker?worker&url';",
      'index.ts': [
        "export { APP } from '@scholion/core';",
        "export { view } from '@scholion/ui';",
        "export { VAULT } from '@scholion/vault';",
        'export const WEB = 1;',
      ].join('\n'),
      'storage-worker-url.ts':
        "export { default } from '@scholion/vault/storage-worker?worker&url';",
      'check-worker-url.ts':
        "export { default } from '@scholion/vault/device-check-worker?worker&url';",
      'dev/check-worker-url.ts':
        "export { default } from '@scholion/vault/device-check-worker?worker&url';",
      'uses-core-testing.ts': "export { APP } from '@scholion/core/testing';",
      'dev/uses-core-testing.ts': "export { APP } from '@scholion/core/testing';",
      'uses-test-utils.ts': "export { fake } from '@scholion/test-utils';",
      'uses-mcp.ts': "export { MCP } from '@scholion/mcp';",
      'uses-lab.ts': "export { LAB } from '@scholion/lab';",
      'uses-virtual.ts': "export { made } from 'virtual:made-by-a-plugin';",
      '../vite.config.ts': "export { defineConfig } from 'vite';\nexport { URL } from 'node:url';",
    },
  },
  'apps/mcp': {
    dependencies: ['@scholion/core', '@scholion/vault', '@scholion/ui'],
    files: {
      'index.ts': "export { APP } from '@scholion/core';\nexport const MCP = 1;",
      'uses-vault.ts': "export { VAULT } from '@scholion/vault';",
      'uses-ui.ts': "export { view } from '@scholion/ui';",
      'dev/uses-core-testing.ts': "export { APP } from '@scholion/core/testing';",
    },
  },
  e2e: {
    devDependencies: [
      '@scholion/core',
      '@scholion/test-utils',
      '@scholion/vault',
      '@scholion/web',
      '@scholion/lab',
    ],
    files: {
      'uses-core.ts':
        "export { APP } from '@scholion/core';\nexport { fake } from '@scholion/test-utils';",
      'uses-vault.ts': "export { VAULT } from '@scholion/vault';",
      'uses-app.ts': "export { WEB } from '@scholion/web';",
      'uses-lab.ts': "export { LAB } from '@scholion/lab';",
    },
  },
  scripts: {
    dependencies: ['@scholion/web', '@scholion/core', '@scholion/lab'],
    files: {
      'index.ts': 'export const CHECK = 1;',
      'check.ts': "export { WEB } from '@scholion/web';\nexport { APP } from '@scholion/core';",
      'uses-lab.ts': "export { LAB } from '@scholion/lab';",
    },
  },
  'spikes/lab': {
    dependencies: ['@scholion/core', '@scholion/web', 'hash-wasm'],
    devDependencies: ['@scholion/test-utils'],
    files: {
      'uses-test-utils.ts': "export { fake } from '@scholion/test-utils';",
      'lab.test.ts': "export { fake } from '@scholion/test-utils';",
      'index.ts': "export { APP } from '@scholion/core';\nexport const LAB = 1;",
      'uses-app.ts': "export { WEB } from '@scholion/web';",
      'relative-core.ts': "export { APP } from '../../../packages/core/src/index.ts';",
      'uses-hash-wasm.ts': "export { argon2id } from 'hash-wasm';",
    },
  },
};

const NPM_PACKAGES = ['zod', 'left-pad', 'react', 'vitest', 'vite', 'fast-check', 'hash-wasm'];

function manifestName(dir: string): string {
  return `@scholion/${path.basename(dir)}`;
}

function write(file: string, content: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

/** A workspace laid out like pnpm's: workspace dependencies are symlinks, npm packages live in the root. */
function createFixture(): string {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'scholion-deps-')));
  try {
    fillFixture(root);
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
  return root;
}

function fillFixture(root: string): void {
  write(path.join(root, 'package.json'), JSON.stringify({ name: 'fixture', private: true }));
  for (const name of NPM_PACKAGES) {
    const dir = path.join(root, 'node_modules', name);
    write(
      path.join(dir, 'package.json'),
      JSON.stringify({ name, type: 'module', main: 'index.js' }),
    );
    write(path.join(dir, 'index.js'), 'export {};');
  }
  const dirs = new Map(Object.keys(FIXTURE).map((dir) => [manifestName(dir), dir]));
  for (const [dir, { dependencies = [], devDependencies = [], files }] of Object.entries(FIXTURE)) {
    const version = (names: readonly string[]) =>
      Object.fromEntries(
        names.map((name) => [name, name.startsWith('@scholion/') ? 'workspace:*' : '1.0.0']),
      );
    write(
      path.join(root, dir, 'package.json'),
      JSON.stringify({
        name: manifestName(dir),
        type: 'module',
        exports: {
          '.': './src/index.ts',
          './testing': './src/testing/index.ts',
          './argon2id-worker': './src/argon2id-worker.ts',
        },
        dependencies: version(dependencies),
        devDependencies: version(devDependencies),
      }),
    );
    for (const [file, content] of Object.entries(files))
      write(path.join(root, dir, 'src', file), content);
    for (const name of [...dependencies, ...devDependencies]) {
      const target = dirs.get(name);
      if (target === undefined) continue;
      const link = path.join(root, dir, 'node_modules', name);
      mkdirSync(path.dirname(link), { recursive: true });
      symlinkSync(path.relative(path.dirname(link), path.join(root, target)), link);
    }
  }
}

let root: string | undefined;
let violations: readonly DependencyViolation[] = [];

beforeAll(async () => {
  root = createFixture();
  ({ violations } = await checkDependencies(root));
}, 30_000);

afterAll(() => {
  if (root !== undefined) rmSync(root, { recursive: true, force: true });
});

/** The violations reported for one fixture file, as `rule → target`. */
function reported(file: string): string[] {
  return violations.filter(({ from }) => from === file).map(({ rule, to }) => `${rule} → ${to}`);
}

describe('the dependency rules on a fixture workspace', () => {
  it('M00-03b rejects an import from ui into core', () => {
    expect(reported('packages/ui/src/uses-core.ts')).toEqual([
      'ui-allowed-packages → packages/core/src/index.ts',
    ]);
  });

  it('M00-03b rejects an import from core into a package its row does not name', () => {
    expect(reported('packages/core/src/uses-vault.ts')).toEqual([
      'core-allowed-packages → packages/vault/src/index.ts',
    ]);
  });

  it('M00-03b accepts an import its row allows', () => {
    expect(reported('packages/vault/src/uses-core.ts')).toEqual([]);
    expect(reported('apps/mcp/src/index.ts')).toEqual([]);
  });

  it('M00-03b rejects value imports where the row allows types only', () => {
    expect(reported('packages/markdown/src/value-from-core.ts')).toEqual([
      'markdown-types-only-from-core → packages/core/src/index.ts',
    ]);
    expect(reported('packages/ai-interop/src/value-from-vault.ts')).toEqual([
      'ai-interop-types-only-from-vault → packages/vault/src/index.ts',
    ]);
  });

  it('M00-03b accepts type imports, and value imports in tests, where the row allows types only', () => {
    expect(reported('packages/markdown/src/types-from-core.ts')).toEqual([]);
    expect(reported('packages/ai-interop/src/types-from-vault.ts')).toEqual([]);
    expect(reported('packages/markdown/src/value-in-test.test.ts')).toEqual([]);
  });

  it('M00-03b rejects an npm package that a "nothing else" row does not name', () => {
    expect(reported('packages/core/src/uses-left-pad.ts')).toEqual([
      'core-allowed-externals → node_modules/left-pad/index.js',
    ]);
    expect(reported('packages/crypto/src/uses-left-pad.ts')).toEqual([
      'crypto-allowed-externals → node_modules/left-pad/index.js',
    ]);
    expect(reported('packages/core/src/uses-zod.ts')).toEqual([]);
    expect(reported('packages/crypto/src/uses-zod.ts')).toEqual([]);
  });

  it('M00-09c only the Argon2id module of crypto and the lab import hash-wasm', () => {
    for (const file of [
      'packages/crypto/src/uses-hash-wasm.ts',
      'packages/vault/src/uses-hash-wasm.ts',
    ]) {
      expect(reported(file), file).toEqual([
        'hash-wasm-only-for-argon2id → node_modules/hash-wasm/index.js',
      ]);
    }
    expect(reported('packages/crypto/src/argon2id.ts')).toEqual([]);
    expect(reported('packages/crypto/src/argon2id.test.ts')).toEqual([]);
    expect(reported('spikes/lab/src/uses-hash-wasm.ts')).toEqual([]);
  });

  it('M00-09c nothing runs Argon2id outside its worker', () => {
    expect(reported('packages/crypto/src/uses-argon2id.ts')).toEqual([
      'argon2id-only-in-its-worker → packages/crypto/src/argon2id.ts',
    ]);
    for (const file of ['packages/crypto/src/uses-worker.ts', 'apps/web/src/uses-worker.ts']) {
      expect(reported(file), file).toEqual([
        'argon2id-only-in-its-worker → packages/crypto/src/argon2id-worker.ts',
      ]);
    }
    expect(reported('packages/crypto/src/argon2id-worker.ts')).toEqual([]);
    expect(reported('apps/web/src/worker-url.ts')).toEqual([]);
    expect(reported('packages/ui/src/worker-url.ts')).toEqual([
      'worker-url-only-in-apps → @scholion/crypto/argon2id-worker?worker&url',
    ]);
  });

  it('M00-09l only an app starts the storage worker, and only a page below /dev/ the one of the checks', () => {
    expect(reported('apps/web/src/storage-worker-url.ts')).toEqual([]);
    expect(reported('packages/ui/src/storage-worker-url.ts')).toEqual([
      'worker-url-only-in-apps → @scholion/vault/storage-worker?worker&url',
    ]);
    expect(reported('apps/web/src/dev/check-worker-url.ts')).toEqual([]);
    expect(reported('apps/web/src/check-worker-url.ts')).toEqual([
      'check-worker-url-only-below-dev → @scholion/vault/device-check-worker?worker&url',
    ]);
  });

  it('M00-09l only a page below /dev/ takes test support into the app', () => {
    expect(reported('apps/web/src/dev/uses-core-testing.ts')).toEqual([]);
    for (const file of [
      'apps/web/src/uses-core-testing.ts',
      'apps/mcp/src/dev/uses-core-testing.ts',
    ]) {
      expect(reported(file), file).toEqual([
        'not-to-test-support → packages/core/src/testing/index.ts',
      ]);
    }
  });

  it('M00-03b rejects Node built-ins in core outside its tests', () => {
    expect(reported('packages/core/src/uses-fs.ts')).toEqual(['core-no-node-builtins → fs']);
    expect(reported('packages/core/src/reads-fixture.test.ts')).toEqual([]);
  });

  it('M00-03b rejects React reachable from the MCP server through another package', () => {
    expect(reported('apps/mcp/src/uses-vault.ts')).toEqual([
      'mcp-never-react → node_modules/react/index.js',
    ]);
    expect(reported('packages/vault/src/view.ts')).toEqual([]);
  });

  it('M00-03b rejects a package the MCP server row does not name', () => {
    expect(reported('apps/mcp/src/uses-ui.ts')).toEqual([
      'mcp-allowed-packages → packages/ui/src/index.ts',
      'mcp-never-react → node_modules/react/index.js',
    ]);
  });

  it('M00-03b rejects imports from an app, and from one app into another', () => {
    expect(reported('packages/vault/src/uses-app.ts')).toEqual([
      'not-to-app-or-scripts → apps/web/src/index.ts',
    ]);
    expect(reported('packages/vault/src/uses-scripts.ts')).toEqual([
      'not-to-app-or-scripts → scripts/src/index.ts',
    ]);
    expect(reported('apps/web/src/uses-mcp.ts')).toEqual([
      'not-to-app-or-scripts → apps/mcp/src/index.ts',
    ]);
    expect(reported('scripts/src/check.ts')).toEqual([]);
  });

  it('M00-13a e2e tests import test-utils and core, and reach the app only through the browser', () => {
    expect(reported('e2e/src/uses-core.ts')).toEqual([]);
    expect(reported('e2e/src/uses-vault.ts')).toEqual([
      'e2e-allowed-packages → packages/vault/src/index.ts',
    ]);
    expect(reported('e2e/src/uses-app.ts')).toEqual([
      'not-to-app-or-scripts → apps/web/src/index.ts',
    ]);
  });

  it('M00-03b rejects a relative import into another package', () => {
    expect(reported('packages/vault/src/relative-core.ts')).toEqual([
      'no-relative-import-across-packages → packages/core/src/index.ts',
    ]);
  });

  it('M00-15a rejects an import from an app into spikes', () => {
    expect(reported('apps/web/src/uses-lab.ts')).toEqual([
      'not-to-spikes → spikes/lab/src/index.ts',
    ]);
  });

  it('M00-15a rejects imports from packages, e2e tests and scripts into spikes', () => {
    for (const file of [
      'packages/vault/src/uses-lab.ts',
      'e2e/src/uses-lab.ts',
      'scripts/src/uses-lab.ts',
    ]) {
      expect(reported(file), file).toEqual(['not-to-spikes → spikes/lab/src/index.ts']);
    }
  });

  it('M00-15a a spike imports any package by name, but no app and nothing by a relative path', () => {
    expect(reported('spikes/lab/src/index.ts')).toEqual([]);
    expect(reported('spikes/lab/src/uses-app.ts')).toEqual([
      'not-to-app-or-scripts → apps/web/src/index.ts',
    ]);
    expect(reported('spikes/lab/src/relative-core.ts')).toEqual([
      'no-relative-import-across-packages → packages/core/src/index.ts',
    ]);
  });

  it('M00-15a a spike imports test-utils only in its tests', () => {
    expect(reported('spikes/lab/src/lab.test.ts')).toEqual([]);
    expect(reported('spikes/lab/src/uses-test-utils.ts')).toEqual([
      'test-utils-only-in-tests → packages/test-utils/src/index.ts',
    ]);
  });

  it('M00-03b keeps test-utils and test files out of production code', () => {
    expect(reported('packages/vault/src/uses-test-utils.ts')).toEqual([
      'test-utils-only-in-tests → packages/test-utils/src/index.ts',
    ]);
    expect(reported('apps/web/src/uses-test-utils.ts')).toEqual([
      'test-utils-only-in-tests → packages/test-utils/src/index.ts',
    ]);
    expect(reported('packages/vault/src/uses-a-test.ts')).toEqual([
      'not-to-test → packages/vault/src/vault.test.ts',
    ]);
    expect(reported('packages/vault/src/vault.test.ts')).toEqual([]);
  });

  it('M00-13c rejects an import from test-utils into any other package', () => {
    expect(reported('packages/test-utils/src/uses-core.ts')).toEqual([
      'test-utils-allowed-packages → packages/core/src/index.ts',
    ]);
    expect(reported('packages/test-utils/src/index.ts')).toEqual([]);
  });

  it('M00-13c treats src/testing as test code: development dependencies, test-utils and values', () => {
    expect(reported('packages/core/src/testing/index.ts')).toEqual([]);
    expect(reported('packages/markdown/src/testing/index.ts')).toEqual([]);
  });

  it('M00-13c lets tests use the test support of packages their row names', () => {
    expect(reported('packages/vault/src/core-testing.test.ts')).toEqual([]);
    expect(reported('packages/ui/src/core-testing.test.ts')).toEqual([
      'ui-allowed-packages → packages/core/src/testing/index.ts',
    ]);
  });

  it('M00-13c keeps test support out of production code', () => {
    expect(reported('packages/core/src/uses-testing.ts')).toEqual([
      'not-to-test-support → packages/core/src/testing/index.ts',
    ]);
    expect(reported('packages/vault/src/uses-core-testing.ts')).toEqual([
      'not-to-test-support → packages/core/src/testing/index.ts',
    ]);
  });

  it('M00-13c keeps test support and test-utils out of build configuration', () => {
    expect(reported('packages/vault/config/uses-testing.ts')).toEqual([
      'not-to-test-support → packages/core/src/testing/index.ts',
      'test-utils-only-in-tests → packages/test-utils/src/index.ts',
    ]);
  });

  it('M00-03b rejects a devDependency in production code but not in tests or build configuration', () => {
    expect(reported('packages/vault/src/uses-vitest.ts')).toEqual([
      'no-dev-dependency-in-production → node_modules/vitest/index.js',
    ]);
    expect(reported('apps/web/vite.config.ts')).toEqual([]);
  });

  it('M00-03b rejects production code that imports build configuration', () => {
    expect(reported('packages/crypto/src/uses-config.ts')).toEqual([
      'not-to-tooling → packages/crypto/config/helper.ts',
    ]);
    // The configuration itself may use what its row forbids to production code.
    expect(reported('packages/crypto/config/helper.ts')).toEqual([]);
  });

  it('M00-03b follows a source file whose name contains node_modules', () => {
    expect(reported('packages/crypto/src/node_modules_shim.ts')).toEqual([
      'crypto-allowed-externals → node_modules/left-pad/index.js',
    ]);
  });

  it('M00-03b rejects an undeclared npm package and an import that resolves to nothing', () => {
    expect(reported('packages/vault/src/undeclared.ts')).toEqual([
      'no-undeclared-dependency → node_modules/left-pad/index.js',
    ]);
    expect(reported('packages/vault/src/missing.ts')).toEqual([
      'not-to-unresolvable → ./does-not-exist.ts',
    ]);
    // Vite plugin modules exist only inside the build.
    expect(reported('apps/web/src/uses-virtual.ts')).toEqual([]);
  });

  it('M00-03b rejects a runtime import cycle but not a cycle of type imports', () => {
    // dependency-cruiser reports a cycle once, at the edge where its walk closes it.
    const cycle = [
      ...reported('packages/vault/src/cycle-a.ts'),
      ...reported('packages/vault/src/cycle-b.ts'),
    ];
    expect(cycle).toHaveLength(1);
    expect(cycle[0]).toMatch(/^no-circular → packages\/vault\/src\/cycle-[ab]\.ts$/);
    expect(reported('packages/vault/src/type-cycle-a.ts')).toEqual([]);
    expect(reported('packages/vault/src/type-cycle-b.ts')).toEqual([]);
  });

  it('M00-03b reports nothing beyond the violations the tests above expect', () => {
    const expected = new Set([
      'packages/ui/src/uses-core.ts',
      'packages/core/src/uses-vault.ts',
      'packages/markdown/src/value-from-core.ts',
      'packages/ai-interop/src/value-from-vault.ts',
      'packages/core/src/uses-left-pad.ts',
      'packages/crypto/src/uses-left-pad.ts',
      'packages/crypto/src/uses-config.ts',
      'packages/crypto/src/node_modules_shim.ts',
      'packages/core/src/uses-fs.ts',
      'apps/mcp/src/uses-vault.ts',
      'apps/mcp/src/uses-ui.ts',
      'packages/vault/src/uses-app.ts',
      'packages/vault/src/uses-scripts.ts',
      'apps/web/src/uses-mcp.ts',
      'packages/vault/src/relative-core.ts',
      'packages/vault/src/uses-test-utils.ts',
      'apps/web/src/uses-test-utils.ts',
      'packages/vault/src/uses-a-test.ts',
      'packages/vault/src/uses-vitest.ts',
      'packages/vault/src/undeclared.ts',
      'packages/vault/src/missing.ts',
      'packages/vault/src/cycle-a.ts',
      'packages/vault/src/cycle-b.ts',
      'e2e/src/uses-vault.ts',
      'e2e/src/uses-app.ts',
      'packages/test-utils/src/uses-core.ts',
      'packages/ui/src/core-testing.test.ts',
      'packages/core/src/uses-testing.ts',
      'packages/vault/src/uses-core-testing.ts',
      'packages/vault/config/uses-testing.ts',
      'apps/web/src/uses-lab.ts',
      'packages/vault/src/uses-lab.ts',
      'e2e/src/uses-lab.ts',
      'scripts/src/uses-lab.ts',
      'spikes/lab/src/uses-app.ts',
      'spikes/lab/src/relative-core.ts',
      'packages/crypto/src/uses-argon2id.ts',
      'packages/crypto/src/uses-worker.ts',
      'packages/ui/src/worker-url.ts',
      'packages/ui/src/storage-worker-url.ts',
      'apps/web/src/check-worker-url.ts',
      'apps/mcp/src/dev/uses-core-testing.ts',
      'apps/web/src/uses-core-testing.ts',
      'apps/web/src/uses-worker.ts',
      'packages/crypto/src/uses-hash-wasm.ts',
      'packages/vault/src/uses-hash-wasm.ts',
      'spikes/lab/src/uses-test-utils.ts',
    ]);
    expect(violations.filter(({ from }) => !expected.has(from))).toEqual([]);
  });

  it('M00-03b explains each violation with its rule', () => {
    const text = formatViolations(
      violations.filter(({ from }) => from === 'packages/ui/src/uses-core.ts'),
    );
    expect(text).toContain(
      'ui-allowed-packages: packages/ui/src/uses-core.ts → packages/core/src/index.ts',
    );
    expect(text).toContain('packages/ui may import only no other package');
  });
});

describe('the dependency rules of this repository', () => {
  it('M00-03b the repository follows the dependency rules', async () => {
    const report = await checkDependencies();
    expect(formatViolations(report.violations)).toBe('');
    // A cruise that finds no files would pass as well; the repository has dozens of modules.
    expect(report.modules).toBeGreaterThan(30);
  }, 30_000);

  it('M00-03b the rules equal the dependency table in architecture.md', () => {
    const markdown = readFileSync(path.join(REPO_ROOT, 'docs/tech/architecture.md'), 'utf8');
    expect(parseDependencyTable(markdown)).toEqual(DEPENDENCY_TABLE);
  });

  it('M00-03b every workspace package has a row in the dependency table', () => {
    const rows = new Set(DEPENDENCY_TABLE.map(({ dir }) => dir));
    const missing = listWorkspacePackages()
      .map(({ dir }) => dir)
      .filter((dir) => dir !== '.' && !rows.has(dir));
    expect(missing).toEqual([]);
  });

  it('M00-13c test-utils declares no workspace package, so no package cycle runs through it', () => {
    const testUtils = listWorkspacePackages().find(({ dir }) => dir === 'packages/test-utils');
    const fields = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
    const declared = fields.flatMap((field) => {
      const value = testUtils?.manifest[field];
      return typeof value === 'object' && value !== null ? Object.keys(value) : [];
    });
    expect(declared.filter((name) => name.startsWith('@scholion/'))).toEqual([]);
    // A reader that finds no fields would pass as well; test-utils declares vitest at least.
    expect(declared).toContain('vitest');
  });

  it('M00-03b every rule has a unique name and an explanation', () => {
    const rules = createDependencyRules();
    const names = rules.map(({ name }) => name);
    expect(new Set(names).size).toBe(names.length);
    expect(rules.filter(({ comment }) => comment === undefined || comment === '')).toEqual([]);
  });
});

describe('reading the dependency table', () => {
  const table = (rows: string) =>
    `## Before\n\n### Dependency rules (x)\n\n| Package | May depend on |\n|---|---|\n${rows}\n\nText.\n\n## After\n\n| \`ignored\` | \`core\` |\n`;

  it('M00-03b reads packages, types-only marks, "nothing else", "never React" and "all packages"', () => {
    const rows = parseDependencyTable(
      table(
        [
          '| `core` | `zod`, small things — nothing else |',
          '| `vault` | `core` (types only), fflate |',
          '| `apps/mcp` | `core`, `vault` — never React |',
          '| `apps/web` | all packages |',
          '| `scripts` | any workspace package |',
        ].join('\n'),
      ),
    );
    expect(rows).toEqual([
      { dir: 'packages/core', mayImport: [], onlyExternals: ['zod'] },
      { dir: 'packages/vault', mayImport: ['core'], typesOnly: ['core'] },
      { dir: 'apps/mcp', mayImport: ['core', 'vault'], neverReact: true },
      { dir: 'apps/web', mayImport: 'all' },
      { dir: 'scripts', mayImport: 'all' },
    ]);
  });

  it('M00-03b fails loudly on a row it cannot read', () => {
    expect(() => parseDependencyTable(table('| core | `zod` |'))).toThrow(/unexpected/);
    expect(() => parseDependencyTable('# Nothing here')).toThrow(/no heading/);
  });
});
