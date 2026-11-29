import { parseAllDocuments } from 'yaml';
import { z } from 'zod';
import type { DependencyScope } from './policy.ts';

// pnpm-lock.yaml in lockfile format 9.0. pnpm 12 writes two YAML documents: the first locks the
// package manager itself (`packageManagerDependencies`, `configDependencies`), the second the
// workspace. Each document has its own `importers`, `packages` and `snapshots`.

const importerDependencies = z.record(
  z.string(),
  z.object({ specifier: z.string(), version: z.string() }),
);

// Other importer fields (`dependenciesMeta`, `publishDirectory`, …) do not affect licences.
const importer = z.object({
  dependencies: importerDependencies.optional(),
  optionalDependencies: importerDependencies.optional(),
  devDependencies: importerDependencies.optional(),
  packageManagerDependencies: importerDependencies.optional(),
  configDependencies: importerDependencies.optional(),
});

type ImporterField =
  | 'dependencies'
  | 'optionalDependencies'
  | 'devDependencies'
  | 'packageManagerDependencies'
  | 'configDependencies';

const PRODUCTION_FIELDS: readonly ImporterField[] = ['dependencies', 'optionalDependencies'];
const TOOL_FIELDS: readonly ImporterField[] = [
  'devDependencies',
  'packageManagerDependencies',
  'configDependencies',
];

/**
 * Workspace packages that only tests import (the dependency rules enforce it): their production
 * dependencies — the test runner, fast-check, Testing Library — never reach the app.
 */
export const TEST_ONLY_IMPORTERS: readonly string[] = ['packages/test-utils'];

const lockfileDocument = z.looseObject({
  lockfileVersion: z.literal('9.0'),
  importers: z.record(z.string(), importer).optional(),
  packages: z
    .record(
      z.string(),
      z.looseObject({
        resolution: z.looseObject({ integrity: z.string().optional() }),
      }),
    )
    .optional(),
  snapshots: z
    .record(
      z.string(),
      z.looseObject({
        dependencies: z.record(z.string(), z.string()).optional(),
        optionalDependencies: z.record(z.string(), z.string()).optional(),
      }),
    )
    .optional(),
});

type LockfileDocument = z.infer<typeof lockfileDocument>;

export interface LockedPackage {
  /** `name@version`, the key of the lockfile's `packages` map. */
  readonly id: string;
  readonly name: string;
  readonly version: string;
  /** Integrity hash of the tarball; missing for git, directory and tarball-URL resolutions. */
  readonly integrity?: string;
  /** How the workspace uses the package; missing when no importer reaches it. */
  readonly scope?: DependencyScope;
  /** The shortest chain from a workspace package to this one, e.g. `apps/web`, `vite@8.4.0`. */
  readonly via: readonly string[];
}

/** `name@version` → name and version; the name of a scoped package starts with `@`. */
export function splitPackageId(id: string): { name: string; version: string } {
  const at = id.indexOf('@', 1);
  if (at === -1) throw new Error(`pnpm-lock.yaml: "${id}" is not of the form name@version`);
  return { name: id.slice(0, at), version: id.slice(at + 1) };
}

/**
 * The snapshot key a dependency points to, or undefined for a workspace link. A version may carry
 * resolved peers in parentheses, and an alias (`"foo": "npm:bar@1"`) is locked as `bar@1.0.0`.
 */
function snapshotKey(name: string, version: string): string | undefined {
  if (version.startsWith('link:')) return undefined;
  const [head = ''] = version.split('(');
  return head.lastIndexOf('@') > 0 ? version : `${name}@${version}`;
}

/** The `packages` key of a snapshot key: the snapshot without its peer suffix. */
function packageIdOf(key: string): string {
  const [head = ''] = key.split('(');
  return head;
}

interface Reached {
  scope: DependencyScope;
  via: readonly string[];
}

/**
 * Marks every package of one document that importers reach through `fields` with `scope`, unless an
 * earlier walk marked it; running the production fields first therefore makes `app` win over
 * `tools`. The walk goes by snapshot, not by package: two peer variants of one package can depend on
 * different packages, so a marked package does not stop it.
 */
function mark(
  document: LockfileDocument,
  fields: readonly ImporterField[],
  scope: DependencyScope,
  reached: Map<string, Reached>,
  importers: (dir: string) => boolean = () => true,
): void {
  const snapshots = document.snapshots ?? {};
  const queue: { key: string; via: readonly string[] }[] = [];
  for (const [dir, importer] of Object.entries(document.importers ?? {})) {
    if (!importers(dir)) continue;
    const label = dir === '.' ? '(root)' : dir;
    for (const field of fields) {
      for (const [name, { version }] of Object.entries(importer[field] ?? {})) {
        const key = snapshotKey(name, version);
        if (key !== undefined) queue.push({ key, via: [label] });
      }
    }
  }

  const seen = new Set<string>();
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const { key, via } = next;
    if (seen.has(key)) continue;
    seen.add(key);
    const id = packageIdOf(key);
    if (document.packages?.[id] === undefined) {
      throw new Error(`pnpm-lock.yaml: "${key}" is used but has no entry under packages`);
    }
    const chain = [...via, id];
    if (!reached.has(id)) reached.set(id, { scope, via: chain });

    const snapshot = snapshots[key];
    if (snapshot === undefined) throw new Error(`pnpm-lock.yaml: "${key}" has no snapshot`);
    for (const children of [snapshot.dependencies, snapshot.optionalDependencies]) {
      for (const [name, version] of Object.entries(children ?? {})) {
        const child = snapshotKey(name, version);
        if (child !== undefined) queue.push({ key: child, via: chain });
      }
    }
  }
}

/** Every package of every document of a pnpm lockfile, with how the workspace uses it. */
export function readLockfile(text: string): LockedPackage[] {
  const packages = new Map<string, LockedPackage>();
  const documents = parseAllDocuments(text);
  if (documents.length === 0) throw new Error('pnpm-lock.yaml is empty');
  for (const raw of documents) {
    const [error] = raw.errors;
    if (error !== undefined) throw new Error(`pnpm-lock.yaml is not valid YAML: ${error.message}`);
    const parsed = lockfileDocument.safeParse(raw.toJS());
    if (!parsed.success) {
      throw new Error(
        `pnpm-lock.yaml has a shape the licence check does not know:\n${z.prettifyError(parsed.error)}`,
      );
    }
    const document = parsed.data;
    const reached = new Map<string, Reached>();
    const testOnly = (dir: string): boolean => TEST_ONLY_IMPORTERS.includes(dir);
    mark(document, PRODUCTION_FIELDS, 'app', reached, (dir) => !testOnly(dir));
    mark(document, TOOL_FIELDS, 'tools', reached);
    mark(document, PRODUCTION_FIELDS, 'tools', reached, testOnly);

    for (const [id, entry] of Object.entries(document.packages ?? {})) {
      const usage = reached.get(id);
      const known = packages.get(id);
      if (known?.scope === 'app' || (known?.scope === 'tools' && usage?.scope !== 'app')) continue;
      const { integrity } = entry.resolution;
      packages.set(id, {
        id,
        ...splitPackageId(id),
        ...(integrity !== undefined ? { integrity } : {}),
        ...(usage !== undefined ? { scope: usage.scope } : {}),
        via: usage?.via ?? [],
      });
    }
  }
  return [...packages.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
