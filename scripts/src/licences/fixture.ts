// Fixtures of the licence-check tests (no test file itself, so that several test files share it).
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { stringify } from 'yaml';
import { checkLicences, type LicenceProblem } from './check.ts';
import { splitPackageId } from './lockfile.ts';
import { REGISTRY } from './sources.ts';

// Each test writes a small repository to a temporary folder: a pnpm-lock.yaml and a virtual store
// laid out like pnpm's (`node_modules/.pnpm/<id>/node_modules/<name>`, dependencies as symbolic
// links). Packages marked `installed: false` exist only in a recorded registry answer.
export interface FixturePackage {
  readonly license?: unknown;
  readonly licenses?: unknown;
  readonly installed?: false;
  readonly dependencies?: readonly string[];
  readonly optionalDependencies?: readonly string[];
  /** What the recorded registry answer says instead of the package's own data. */
  readonly registry?: Readonly<Record<string, unknown>>;
}

type ImporterField = 'dependencies' | 'optionalDependencies' | 'devDependencies';

export interface Fixture {
  readonly importers?: Readonly<Record<string, Partial<Record<ImporterField, readonly string[]>>>>;
  readonly packages: Readonly<Record<string, FixturePackage>>;
  /** A lockfile written by hand instead of one generated from `importers` and `packages`. */
  readonly lockfile?: string;
}

const roots: string[] = [];

/** Deletes every folder `writeFixture` made; call it from `afterAll`. */
export function removeFixtures(): void {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
}

export const integrityOf = (id: string): string => `sha512-${Buffer.from(id).toString('base64')}`;

function dependencyMap(ids: readonly string[] = []): Record<string, string> {
  return Object.fromEntries(ids.map((id) => [splitPackageId(id).name, splitPackageId(id).version]));
}

function lockfileOf({ importers = {}, packages }: Fixture): string {
  return stringify({
    lockfileVersion: '9.0',
    importers: Object.fromEntries(
      Object.entries(importers).map(([dir, fields]) => [
        dir,
        Object.fromEntries(
          Object.entries(fields).map(([field, ids]) => [
            field,
            Object.fromEntries(
              ids.map((id) => {
                const { name, version } = splitPackageId(id);
                return [name, { specifier: version, version }];
              }),
            ),
          ]),
        ),
      ]),
    ),
    packages: Object.fromEntries(
      Object.keys(packages).map((id) => [id, { resolution: { integrity: integrityOf(id) } }]),
    ),
    snapshots: Object.fromEntries(
      Object.entries(packages).map(([id, { dependencies, optionalDependencies }]) => [
        id,
        {
          ...(dependencies ? { dependencies: dependencyMap(dependencies) } : {}),
          ...(optionalDependencies
            ? { optionalDependencies: dependencyMap(optionalDependencies) }
            : {}),
        },
      ]),
    ),
  });
}

export function writeFixture(fixture: Fixture): string {
  const root = mkdtempSync(path.join(tmpdir(), 'scholion-licences-'));
  roots.push(root);
  writeFileSync(path.join(root, 'pnpm-lock.yaml'), fixture.lockfile ?? lockfileOf(fixture));
  const storeDir = (id: string): string =>
    path.join(root, 'node_modules', '.pnpm', id.replace('/', '+'), 'node_modules');

  for (const [id, pkg] of Object.entries(fixture.packages)) {
    if (pkg.installed === false) continue;
    const { name, version } = splitPackageId(id);
    const dir = path.join(storeDir(id), name);
    mkdirSync(dir, { recursive: true });
    const manifest = { name, version, license: pkg.license, licenses: pkg.licenses };
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify(manifest));
    for (const dependency of [...(pkg.dependencies ?? []), ...(pkg.optionalDependencies ?? [])]) {
      const target = splitPackageId(dependency);
      const link = path.join(storeDir(id), target.name);
      mkdirSync(path.dirname(link), { recursive: true });
      symlinkSync(path.join(storeDir(dependency), target.name), link);
    }
  }
  return root;
}

/** A recorded npm registry: answers for the packages that are not installed, 404 otherwise. */
export function recordedRegistry(packages: Fixture['packages']): {
  fetch: typeof fetch;
  urls: string[];
  requests: (RequestInit | undefined)[];
} {
  const urls: string[] = [];
  const requests: (RequestInit | undefined)[] = [];
  const answers = new Map(
    Object.entries(packages)
      .filter(([, pkg]) => pkg.installed === false)
      .map(([id, pkg]) => {
        const { name, version } = splitPackageId(id);
        const answer = {
          name,
          version,
          license: pkg.license,
          licenses: pkg.licenses,
          dist: { integrity: integrityOf(id) },
          ...pkg.registry,
        };
        return [`${REGISTRY}/${name.replace('/', '%2f')}/${version}`, answer];
      }),
  );
  const fake = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    urls.push(url);
    requests.push(init);
    const answer = answers.get(url);
    return Promise.resolve(
      answer === undefined
        ? new Response('{"error":"Not found"}', { status: 404 })
        : Response.json(answer),
    );
  };
  return { fetch: fake, urls, requests };
}

export const offline: typeof fetch = () =>
  Promise.reject(new Error('fetch failed: no network in tests'));

export async function problemsOf(
  fixture: Fixture,
  options: { fetch?: typeof fetch; cacheFile?: string | null } = {},
): Promise<LicenceProblem[]> {
  const root = writeFixture(fixture);
  const report = await checkLicences({
    root,
    fetch: options.fetch ?? recordedRegistry(fixture.packages).fetch,
    cacheFile: options.cacheFile ?? null,
  });
  return [...report.problems];
}
