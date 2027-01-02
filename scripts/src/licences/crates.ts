// The Rust libraries compiled into Loro's WebAssembly (M01-01). npm knows nothing about them, so
// `pnpm licenses:loro` writes them down for each version of loro-crdt, from the `Cargo.lock` that
// its core crate is published with; the licence check and the notices of the app read that list.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { type DependencyScope, isAllowed, LICENCE_POLICY, type LicenceRule } from './policy.ts';
import { type LicenceExpression, parseLicenceExpression, satisfies } from './spdx.ts';

export const LORO = 'loro-crdt';
export const CRATES_FILE = 'packages/core/loro-crates.json';
export const UPDATE_COMMAND = 'pnpm licenses:loro';

const crateList = z.object({
  package: z.literal(LORO),
  /** The version of the npm package that the list was written for. */
  version: z.string(),
  crates: z
    .array(
      z.object({
        name: z.string(),
        version: z.string(),
        licence: z.string(),
        /** Where its source is, which the MPL asks to be told. */
        source: z.url(),
        text: z.string().min(1),
      }),
    )
    .min(1),
});
export type CrateList = z.infer<typeof crateList>;

/**
 * Licences allowed for these libraries besides those for npm packages: both as free as MIT. A test
 * keeps the list equal to docs/tech/architecture.md#dependency-policy.
 */
export const CRATE_LICENCES: readonly LicenceRule[] = [
  { id: 'BSL-1.0', scope: 'app' },
  { id: 'Unicode-3.0', scope: 'app' },
];

/** A licence as a crate writes it; `/` is the old way to say `OR`. */
export const crateExpression = (licence: string): string => licence.replaceAll(/\s*\/\s*/g, ' OR ');

/** What is wrong with a list, as `name@version` and a message. */
export function crateProblems(
  list: CrateList,
  loroVersion: string,
  policy: readonly LicenceRule[] = LICENCE_POLICY,
): { readonly id: string; readonly message: string }[] {
  if (list.version !== loroVersion) {
    const message = `${CRATES_FILE} lists the Rust libraries of ${list.version}: run ${UPDATE_COMMAND}`;
    return [{ id: `${LORO}@${loroVersion}`, message }];
  }
  const allowed = [...policy, ...CRATE_LICENCES];
  const scope: DependencyScope = 'app';
  return list.crates.flatMap(({ name, version, licence }) => {
    const parsed = parseLicenceExpression(licence);
    const isFine = (expression: LicenceExpression): boolean =>
      satisfies(expression, (term) => isAllowed(term, scope, allowed));
    if (parsed.ok && isFine(parsed.expression)) return [];
    return [{ id: `${name}@${version}`, message: `licence "${licence}" is not on the allowlist` }];
  });
}

/** The list in the repository; `undefined` where there is none. */
export function readCrateList(root: string): CrateList | undefined {
  const file = path.join(root, CRATES_FILE);
  return existsSync(file) ? crateList.parse(JSON.parse(readFileSync(file, 'utf8'))) : undefined;
}

/**
 * The libraries that a WebAssembly file names by itself, in the places of its panics: not all of
 * them, but each must be in the list, in this version.
 */
export function cratesNamedIn(wasm: Uint8Array): string[] {
  const text = Buffer.from(wasm).toString('latin1');
  const names = text.matchAll(/index\.crates\.io-[0-9a-f]+\/([\w-]+)-(\d+\.\d+\.\d+[\w.+-]*)\//g);
  return [...new Set([...names].map(([, name, version]) => `${name ?? ''}@${version ?? ''}`))];
}
