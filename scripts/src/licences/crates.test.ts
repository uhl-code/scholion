import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../workspace.ts';
import { checkLicences } from './check.ts';
import {
  CRATE_LICENCES,
  crateExpression,
  type CrateList,
  crateProblems,
  cratesNamedIn,
  readCrateList,
} from './crates.ts';
import { removeFixtures, writeFixture } from './fixture.ts';
import { parseCrateLicences } from './policy.ts';

afterAll(removeFixtures);

const listOf = (...licences: readonly string[]): CrateList => ({
  package: 'loro-crdt',
  version: '1.0.0',
  crates: licences.map((licence, index) => ({
    ...{ name: `crate${String(index)}`, version: '0.1.0', licence },
    ...{ source: 'https://crates.io/crates/crate', text: 'Text' },
  })),
});

describe('the Rust libraries inside Loro', () => {
  it('M01-01 a licence that is neither in the policy nor allowed for them is reported', () => {
    const list = listOf('MIT', 'BSL-1.0', 'Unlicense OR MIT', 'GPL-3.0-only', 'MPL-2.0+', 'odd');
    expect(crateProblems(list, '1.0.0')).toEqual([
      { id: 'crate3@0.1.0', message: 'licence "GPL-3.0-only" is not on the allowlist' },
      { id: 'crate5@0.1.0', message: 'licence "odd" is not on the allowlist' },
    ]);
    expect(crateExpression('Apache-2.0 / MIT')).toBe('Apache-2.0 OR MIT');
  });

  it('M01-01 a list for another version of Loro stops the check until it is written anew', () => {
    expect(crateProblems(listOf('MIT'), '1.0.1')).toEqual([
      {
        id: 'loro-crdt@1.0.1',
        message: expect.stringContaining('run pnpm licenses:loro') as string,
      },
    ]);
  });

  it('M01-01 a workspace with Loro and without a list fails, one without Loro does not', async () => {
    const check = async (name: string) =>
      checkLicences({
        root: writeFixture({
          importers: { 'packages/core': { dependencies: [`${name}@1.0.0`] } },
          packages: { [`${name}@1.0.0`]: { license: 'MIT' } },
        }),
        cacheFile: null,
      });
    expect((await check('other')).problems).toEqual([]);
    expect((await check('loro-crdt')).problems).toEqual([
      expect.objectContaining({
        id: 'loro-crdt@1.0.0',
        message: expect.stringContaining('packages/core/loro-crates.json') as string,
      }),
    ]);
  });

  it('M01-01 the list in the repository has every library that the WebAssembly names, in its version', () => {
    const list = readCrateList(REPO_ROOT);
    const wasm = readFileSync(
      path.join(REPO_ROOT, 'packages/core/node_modules/loro-crdt/web/loro_wasm_bg.wasm'),
    );
    const named = cratesNamedIn(wasm);
    expect(named.length).toBeGreaterThan(20);
    const listed = list?.crates.map(({ name, version }) => `${name}@${version}`);
    expect(listed).toEqual(expect.arrayContaining(named));
  });

  it('M01-01 architecture.md names the licences allowed for them', () => {
    const markdown = readFileSync(path.join(REPO_ROOT, 'docs/tech/architecture.md'), 'utf8');
    expect(parseCrateLicences(markdown)).toEqual(CRATE_LICENCES.map(({ id }) => id));
  });
});
