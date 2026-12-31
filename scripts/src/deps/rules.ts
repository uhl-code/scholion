import type { IForbiddenRuleType } from 'dependency-cruiser';

/**
 * One row of the dependency table in docs/tech/architecture.md#dependency-rules. A test keeps
 * this list and that table equal, so a change to either fails until the other follows.
 */
export interface PackageRow {
  /** Workspace directory: `packages/<name>`, `apps/<name>`, `spikes/<name>`, `e2e` or `scripts`. */
  readonly dir: string;
  /** Names of the `packages/*` this one may import, or `all` of them. */
  readonly mayImport: readonly string[] | 'all';
  /** Packages of `mayImport` whose production code may be imported only as types. */
  readonly typesOnly?: readonly string[];
  /**
   * When set, the only npm packages production code may import; Node built-ins are then
   * forbidden too. Rows marked "nothing else" in the table.
   */
  readonly onlyExternals?: readonly string[];
  /** React may not be reachable from production code, not even through other packages. */
  readonly neverReact?: boolean;
}

export const DEPENDENCY_TABLE: readonly PackageRow[] = [
  { dir: 'packages/core', mayImport: [], onlyExternals: ['loro-crdt', 'zod'] },
  { dir: 'packages/markdown', mayImport: ['core'], typesOnly: ['core'] },
  { dir: 'packages/crypto', mayImport: [], onlyExternals: ['zod', 'hash-wasm'] },
  { dir: 'packages/vault', mayImport: ['core', 'markdown', 'crypto'] },
  { dir: 'packages/sync', mayImport: ['core', 'vault', 'crypto'] },
  { dir: 'packages/editor', mayImport: ['core', 'markdown'] },
  { dir: 'packages/citations', mayImport: ['core'] },
  { dir: 'packages/export', mayImport: ['core', 'markdown', 'citations'] },
  { dir: 'packages/ai-interop', mayImport: ['core', 'markdown', 'vault'], typesOnly: ['vault'] },
  { dir: 'packages/ui', mayImport: [] },
  { dir: 'packages/i18n', mayImport: [] },
  { dir: 'packages/test-utils', mayImport: [] },
  { dir: 'apps/web', mayImport: 'all' },
  {
    dir: 'apps/mcp',
    mayImport: ['core', 'vault', 'crypto', 'markdown', 'citations', 'ai-interop'],
    neverReact: true,
  },
  { dir: 'e2e', mayImport: ['test-utils', 'core'] },
  { dir: 'scripts', mayImport: 'all' },
  { dir: 'spikes/crdt', mayImport: 'all' },
  { dir: 'spikes/editor', mayImport: 'all' },
  { dir: 'spikes/lab', mayImport: 'all' },
];

const SPEC = 'docs/tech/architecture.md#dependency-rules-enforced-with-dependency-cruiser-in-ci';

/** Test files, property tests included. */
export const TEST_FILE = String.raw`\.test\.tsx?$`;
/**
 * Test support of an app or package: generators and simulators that build its domain values,
 * exported as `@scholion/<package>/testing`. Test code, never shipped.
 */
export const TEST_SUPPORT = String.raw`^(?:apps|packages)/[^/]+/src/testing/`;
/** Build configuration of an app or package: runs in Node at build time, never ships. */
export const TOOLING_FILE = String.raw`^(?:apps|packages)/[^/]+/(?:config/|[^/]+\.config\.ts$)`;
/** Captures the workspace package a path belongs to as `$1`. */
const PACKAGE_ROOT = String.raw`^((?:apps|packages|spikes)/[^/]+|e2e|scripts)/`;

/**
 * The resolved path of an npm package. pnpm resolves into
 * `node_modules/.pnpm/<id>/node_modules/<name>/`, so the last `node_modules/<name>/` is matched.
 */
function npmPath(names: readonly string[]): string {
  const escaped = names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return `(^|/)node_modules/(${escaped.join('|')})/`;
}

// React, React DOM and every package named after React: react-dom, lucide-react, @tiptap/react,
// @react-aria/button and so on.
export const REACT_PATH = String.raw`(^|/)node_modules/(react|react-[^/]+|[^@/][^/]*-react|@[^/]+/react|@react-[^/]+/[^/]+)/`;

const NPM_TYPES = ['npm', 'npm-dev', 'npm-optional', 'npm-peer', 'npm-bundled'] as const;

function packageName(dir: string): string {
  return dir.slice(dir.lastIndexOf('/') + 1);
}

function rowRules(row: PackageRow): IForbiddenRuleType[] {
  const name = packageName(row.dir);
  const from = `^${row.dir}/`;
  const production = { path: from, pathNot: [TEST_FILE, TEST_SUPPORT, TOOLING_FILE] };
  const rules: IForbiddenRuleType[] = [];

  if (row.mayImport !== 'all') {
    // test-utils is allowed here; the rule test-utils-only-in-tests keeps it out of production.
    const allowed = [...new Set([name, ...row.mayImport, 'test-utils'])];
    rules.push({
      name: `${name}-allowed-packages`,
      comment: `${row.dir} may import only ${row.mayImport.join(', ') || 'no other package'} (${SPEC})`,
      severity: 'error',
      from: { path: from },
      to: { path: '^packages/', pathNot: `^packages/(${allowed.join('|')})/` },
    });
  }

  for (const target of row.typesOnly ?? []) {
    rules.push({
      name: `${name}-types-only-from-${target}`,
      comment: `${row.dir} may import only types from packages/${target}: use "import type" (${SPEC})`,
      severity: 'error',
      from: production,
      to: { path: `^packages/${target}/`, dependencyTypesNot: ['type-only'] },
    });
  }

  if (row.onlyExternals !== undefined) {
    const allowedNpm = row.onlyExternals;
    rules.push(
      {
        name: `${name}-allowed-externals`,
        comment: `${row.dir} may use only ${allowedNpm.join(', ') || 'no npm package'}; name a new one in the table first (${SPEC})`,
        severity: 'error',
        from: production,
        to: {
          dependencyTypes: [...NPM_TYPES],
          ...(allowedNpm.length > 0 ? { pathNot: npmPath(allowedNpm) } : {}),
        },
      },
      {
        name: `${name}-no-node-builtins`,
        comment: `${row.dir} runs in the browser and its row says "nothing else": no Node built-ins (${SPEC})`,
        severity: 'error',
        from: production,
        to: { dependencyTypes: ['core'] },
      },
    );
  }

  if (row.neverReact === true) {
    rules.push({
      name: `${name}-never-react`,
      comment: `${row.dir} never loads React, not even through a package it imports (${SPEC})`,
      severity: 'error',
      from: production,
      to: { path: REACT_PATH, reachable: true },
    });
  }
  return rules;
}

/** Pages below /dev/, which no build of the web app for the public contains (docs/tech/platforms-release.md). */
const DEV_PAGE = String.raw`^apps/web/src/dev/`;

/** The addresses of workers that an app starts, as Vite gives them to it. */
const WORKER_URL = String.raw`^@scholion/(crypto/argon2id-worker|vault/storage-worker)\?worker&url$`;
const CHECK_WORKER_URL = String.raw`^@scholion/vault/device-check-worker\?worker&url$`;

/** Rules beyond the table: they keep the graph honest so that the table rules can hold. */
const GENERAL_RULES: readonly IForbiddenRuleType[] = [
  {
    name: 'no-circular',
    comment:
      'Import cycles break module initialisation order; cycles made only of type imports are erased and allowed',
    severity: 'error',
    from: {},
    to: { circular: true, viaOnly: { dependencyTypesNot: ['type-only'] } },
  },
  {
    name: 'not-to-unresolvable',
    comment: 'The import resolves to no file; a workspace package must be declared to be linked',
    severity: 'error',
    from: {},
    // Modules that a Vite plugin makes exist only inside the build, and the resolver does not find an
    // entry of `exports` once a Vite query follows it.
    to: {
      couldNotResolve: true,
      pathNot: ['^virtual:', WORKER_URL, CHECK_WORKER_URL],
    },
  },
  {
    name: 'no-undeclared-dependency',
    comment: "The npm package is not declared in the importing package's package.json",
    severity: 'error',
    from: {},
    to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
  },
  {
    name: 'no-dev-dependency-in-production',
    comment: 'Production code uses a devDependency; move it to dependencies or the code to a test',
    severity: 'error',
    from: { path: '^(apps|packages)/', pathNot: [TEST_FILE, TEST_SUPPORT, TOOLING_FILE] },
    to: { dependencyTypes: ['npm-dev'] },
  },
  {
    name: 'no-relative-import-across-packages',
    comment: 'Import another workspace package by its name, so that its exports and rules apply',
    severity: 'error',
    from: { path: PACKAGE_ROOT },
    to: { path: PACKAGE_ROOT, pathNot: '^$1/', dependencyTypes: ['local'] },
  },
  {
    name: 'not-to-app-or-scripts',
    comment: `No package, spike or e2e test imports from an app or from scripts, and no app from another app (${SPEC})`,
    severity: 'error',
    // e2e tests reach the app only through the browser.
    from: { path: String.raw`^((?:apps|packages|spikes)/[^/]+|e2e)/` },
    to: { path: '^(apps/[^/]+|scripts)/', pathNot: '^$1/' },
  },
  {
    // Spikes are throwaway code that M00-16 removes; nothing that stays may depend on them.
    name: 'not-to-spikes',
    comment: `Only spikes import from spikes/: the product, its tests and scripts never do (${SPEC})`,
    severity: 'error',
    from: { pathNot: '^spikes/' },
    to: { path: '^spikes/' },
  },
  {
    name: 'test-utils-only-in-tests',
    comment: `Only test files and test support (src/testing/) import packages/test-utils (${SPEC})`,
    severity: 'error',
    from: {
      path: '^(apps|packages|spikes)/',
      pathNot: [TEST_FILE, TEST_SUPPORT, '^packages/test-utils/'],
    },
    to: { path: '^packages/test-utils/' },
  },
  {
    name: 'not-to-test',
    comment: 'Production code never imports a test file',
    severity: 'error',
    from: { pathNot: TEST_FILE },
    to: { path: TEST_FILE },
  },
  {
    // Test support may use development dependencies such as fast-check; imported from production
    // code it would carry them into the app. A page below /dev/ runs checks on a device.
    name: 'not-to-test-support',
    comment: `Production code never imports test support (src/testing/, @scholion/<package>/testing) (${SPEC})`,
    severity: 'error',
    from: { path: '^(apps|packages)/', pathNot: [TEST_FILE, TEST_SUPPORT, DEV_PAGE] },
    to: { path: TEST_SUPPORT },
  },
  {
    // hash-wasm also has hashes, HMAC and PBKDF2, which the app takes from Web Crypto or not at all.
    // The lab compares it with other builds until M00-16 removes it.
    name: 'hash-wasm-only-for-argon2id',
    comment:
      'Only packages/crypto/src/argon2id.ts and its test import hash-wasm (docs/decisions/0012-encryption.md)',
    severity: 'error',
    from: { pathNot: [String.raw`^packages/crypto/src/argon2id(\.test)?\.ts$`, '^spikes/lab/'] },
    to: { path: npmPath(['hash-wasm']) },
  },
  {
    // Outside its worker, Argon2id would block the thread and leave traces of the passphrase and
    // the key in memory that nothing frees.
    name: 'argon2id-only-in-its-worker',
    comment:
      'Nothing imports the Argon2id worker or what it runs: an app starts it by its URL, `…/argon2id-worker?worker&url` (docs/tech/encryption.md#cryptography)',
    severity: 'error',
    from: {
      pathNot: [TEST_FILE, TEST_SUPPORT, String.raw`^packages/crypto/src/argon2id-worker\.ts$`],
    },
    to: { path: String.raw`^packages/crypto/src/argon2id(-worker)?\.ts$` },
  },
  {
    // The resolver does not find these URLs (see not-to-unresolvable), so no other rule sees them.
    name: 'worker-url-only-in-apps',
    comment:
      'Only an app starts a worker of a package, which takes a function that does or the worker itself (docs/decisions/0012-encryption.md, docs/tech/storage-sync.md)',
    severity: 'error',
    from: { pathNot: '^(apps|spikes)/' },
    to: { path: WORKER_URL },
  },
  {
    name: 'check-worker-url-only-below-dev',
    comment: 'The worker that fails on purpose belongs to the page /dev/storage alone',
    severity: 'error',
    from: { pathNot: DEV_PAGE },
    to: { path: CHECK_WORKER_URL },
  },
  {
    // Build configuration is exempt from the npm and built-in limits of its row; imported from
    // production code it would carry them past those limits.
    name: 'not-to-tooling',
    comment: 'Production code never imports build configuration (config/, *.config.ts)',
    severity: 'error',
    from: { path: '^(apps|packages)/', pathNot: [TEST_FILE, TEST_SUPPORT, TOOLING_FILE] },
    to: { path: TOOLING_FILE },
  },
];

/** Every forbidden rule: the general ones, then those of each table row. */
export function createDependencyRules(
  table: readonly PackageRow[] = DEPENDENCY_TABLE,
): IForbiddenRuleType[] {
  return [...GENERAL_RULES, ...table.flatMap(rowRules)];
}
