import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { LockedPackage } from './lockfile.ts';

/** The licence fields of a package manifest, as the package declares them. */
export interface DeclaredLicence {
  readonly license?: unknown;
  readonly licenses?: unknown;
}

export type LicenceLookup =
  | { readonly ok: true; readonly declared: DeclaredLicence }
  | { readonly ok: false; readonly reason: string };

const manifest = z.looseObject({
  name: z.string(),
  version: z.string(),
  license: z.unknown().optional(),
  licenses: z.unknown().optional(),
});

function licenceFields(value: DeclaredLicence): DeclaredLicence {
  return {
    ...(value.license !== undefined ? { license: value.license } : {}),
    ...(value.licenses !== undefined ? { licenses: value.licenses } : {}),
  };
}

function isRealDirectory(dir: string): boolean {
  try {
    const stat = lstatSync(dir);
    return stat.isDirectory() && !stat.isSymbolicLink();
  } catch {
    return false;
  }
}

function childNames(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

/**
 * Whether a virtual-store entry is named after `name@version`: pnpm writes `@scope+name@1.0.0`,
 * followed by `_…` for resolved peers.
 */
function isStoreEntryOf(entry: string, name: string, version: string): boolean {
  const prefix = `${name.replace('/', '+')}@${version}`;
  return entry === prefix || entry.startsWith(`${prefix}_`) || entry.startsWith(`${prefix}(`);
}

/**
 * The licence fields of every package installed in pnpm's virtual store, by `name@version`. Each
 * `node_modules/.pnpm/<entry>/node_modules` holds the package itself as a directory and its
 * dependencies as symbolic links, so only real directories count. The manifests come from the
 * tarballs pnpm verified against the lockfile. A manifest counts only where pnpm would have put it,
 * so that no package can speak for another one, such as an uninstalled binary for another platform;
 * anything else is read from the registry instead.
 */
export function readInstalledLicences(root: string): Map<string, DeclaredLicence> {
  const store = path.join(root, 'node_modules', '.pnpm');
  const found = new Map<string, DeclaredLicence>();
  for (const entry of childNames(store)) {
    const modules = path.join(store, entry, 'node_modules');
    const candidates = childNames(modules).flatMap((name) =>
      name.startsWith('@')
        ? childNames(path.join(modules, name)).map((inner) => `${name}/${inner}`)
        : [name],
    );
    for (const name of candidates) {
      const dir = path.join(modules, name);
      if (!isRealDirectory(dir)) continue;
      let value: unknown;
      try {
        value = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
      } catch {
        continue;
      }
      const parsed = manifest.safeParse(value);
      if (
        parsed.success &&
        parsed.data.name === name &&
        isStoreEntryOf(entry, name, parsed.data.version)
      ) {
        found.set(`${name}@${parsed.data.version}`, licenceFields(parsed.data));
      }
    }
  }
  return found;
}

// The registry pnpm installs from. Packages of other platforms are not installed, so their licence
// comes from the registry's metadata for the exact version, tied to the lockfile by the integrity.
export const REGISTRY = 'https://registry.npmjs.org';

const PACKAGE_NAME = /^(?:@[A-Za-z0-9][\w.-]*\/)?[A-Za-z0-9][\w.-]*$/;
const PACKAGE_VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]*$/;
// Metadata of one version is a few kilobytes; anything far larger is not what was asked for.
const MAX_RESPONSE_BYTES = 1_000_000;
const TIMEOUT_MS = 20_000;
const PARALLEL_REQUESTS = 8;

const registryVersion = z.looseObject({
  ...manifest.shape,
  dist: z.looseObject({ integrity: z.string().optional(), shasum: z.string().optional() }),
});

/** The integrity the registry reports, in the form pnpm writes to the lockfile. */
function registryIntegrity(dist: z.infer<typeof registryVersion>['dist']): string | undefined {
  if (dist.integrity !== undefined) return dist.integrity;
  // Very old versions only have a SHA-1 shasum in hex, which pnpm locks as `sha1-<base64>`.
  if (dist.shasum !== undefined && /^[0-9a-f]{40}$/.test(dist.shasum)) {
    return `sha1-${Buffer.from(dist.shasum, 'hex').toString('base64')}`;
  }
  return undefined;
}

/** The body as text, or undefined as soon as it grows beyond `limit` bytes. */
async function readCapped(response: Response, limit: number): Promise<string | undefined> {
  if (Number(response.headers.get('content-length') ?? 0) > limit) {
    await response.body?.cancel();
    return undefined;
  }
  if (response.body === null) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Node types the body as a stream of `any`; fetch always delivers bytes.
  const reader: ReadableStreamDefaultReader<Uint8Array> = response.body.getReader();
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    size += read.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(read.value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function fetchFromRegistry(
  locked: LockedPackage,
  fetchImpl: typeof fetch,
): Promise<LicenceLookup> {
  const { name, version, integrity } = locked;
  if (integrity === undefined) {
    return {
      ok: false,
      reason:
        'not installed, and not locked from the npm registry by integrity, so its licence cannot be read; install it on a platform that uses it, or review it by hand',
    };
  }
  if (!PACKAGE_NAME.test(name) || !PACKAGE_VERSION.test(version)) {
    return { ok: false, reason: 'name or version not accepted by the registry lookup' };
  }
  const url = `${REGISTRY}/${name.replace('/', '%2f')}/${encodeURIComponent(version)}`;
  let body: string | undefined;
  try {
    const response = await fetchImpl(url, {
      headers: { accept: 'application/json' },
      // The registry answers version metadata directly; a redirect could lead anywhere.
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      return { ok: false, reason: `the registry answered ${String(response.status)} for ${url}` };
    }
    body = await readCapped(response, MAX_RESPONSE_BYTES);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      reason: `could not reach the npm registry (${detail}); connect to the internet and run the check again`,
    };
  }
  if (body === undefined) {
    return { ok: false, reason: `registry metadata for ${url} is larger than expected` };
  }
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return { ok: false, reason: `registry metadata for ${url} is not JSON` };
  }
  const parsed = registryVersion.safeParse(value);
  if (!parsed.success || parsed.data.name !== name || parsed.data.version !== version) {
    return { ok: false, reason: `registry metadata for ${url} does not describe ${locked.id}` };
  }
  if (registryIntegrity(parsed.data.dist) !== integrity) {
    return {
      ok: false,
      reason:
        'the registry reports a different integrity than pnpm-lock.yaml, so its metadata may not describe the locked tarball',
    };
  }
  return { ok: true, declared: licenceFields(parsed.data) };
}

// Published versions never change, so registry answers are kept between runs; afterwards the
// check works offline. An entry counts only while its integrity matches the lockfile.
const cacheFile = z.object({
  version: z.literal(1),
  entries: z.record(
    z.string(),
    z.object({
      integrity: z.string(),
      license: z.unknown().optional(),
      licenses: z.unknown().optional(),
    }),
  ),
});

type CacheEntries = z.infer<typeof cacheFile>['entries'];

function readCache(file: string): CacheEntries {
  try {
    const parsed = cacheFile.safeParse(JSON.parse(readFileSync(file, 'utf8')));
    return parsed.success ? parsed.data.entries : {};
  } catch {
    return {};
  }
}

function writeCache(file: string, entries: CacheEntries): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${String(process.pid)}.tmp`;
  writeFileSync(temporary, `${JSON.stringify({ version: 1, entries }, null, 2)}\n`);
  renameSync(temporary, file);
}

/** The default cache location, inside `node_modules` so that it is never committed. */
export function defaultCacheFile(root: string): string {
  return path.join(root, 'node_modules', '.cache', 'licences', 'registry.json');
}

export interface RegistryOptions {
  readonly fetch: typeof fetch;
  /** Where registry answers are kept between runs; `null` keeps nothing. */
  readonly cacheFile: string | null;
}

/** Licence fields of packages that are not installed, from the cache or the npm registry. */
export async function readRegistryLicences(
  packages: readonly LockedPackage[],
  options: RegistryOptions,
): Promise<Map<string, LicenceLookup>> {
  const cache = options.cacheFile === null ? {} : readCache(options.cacheFile);
  const results = new Map<string, LicenceLookup>();
  const missing: LockedPackage[] = [];
  for (const locked of packages) {
    const cached = cache[locked.id];
    if (cached !== undefined && cached.integrity === locked.integrity) {
      results.set(locked.id, { ok: true, declared: licenceFields(cached) });
    } else {
      missing.push(locked);
    }
  }

  for (let start = 0; start < missing.length; start += PARALLEL_REQUESTS) {
    const batch = missing.slice(start, start + PARALLEL_REQUESTS);
    const lookups = await Promise.all(
      batch.map((locked) => fetchFromRegistry(locked, options.fetch)),
    );
    batch.forEach((locked, index) => {
      const lookup = lookups[index];
      if (lookup === undefined) return;
      results.set(locked.id, lookup);
      if (lookup.ok && locked.integrity !== undefined) {
        cache[locked.id] = { integrity: locked.integrity, ...lookup.declared };
      }
    });
  }

  if (options.cacheFile !== null && missing.some(({ id }) => results.get(id)?.ok === true)) {
    writeCache(options.cacheFile, cache);
  }
  return results;
}
