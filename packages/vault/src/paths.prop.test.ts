import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { isVaultPath } from './paths.ts';

const part = fc.oneof(
  { weight: 2, arbitrary: fc.constantFrom('..', '.', '', ' ', '.. ', '. .', '...', '~', 'C:') },
  { weight: 1, arbitrary: fc.constantFrom('a', 'b.md', '.scholion', 'nul', '%2e%2e', '\u0000') },
  { weight: 1, arbitrary: fc.string({ unit: 'binary', maxLength: 4 }) },
);
const path = fc
  .array(fc.tuple(part, fc.constantFrom('/', '/', '\\')), { minLength: 1, maxLength: 5 })
  .map((parts) => parts.map(([name, separator]) => name + separator).join(''))
  .chain((text) => fc.constantFrom(text, text.slice(0, -1)));

/** Where a path leads on a system that takes both separators and drops dots and spaces at the end. */
function resolved(text: string): string[] | undefined {
  if (/^[/\\]|^[a-z]:/iu.test(text)) return undefined;
  const folders: string[] = [];
  for (const name of text.split(/[/\\]/u)) {
    if (/^\.\.[. ]*$/u.test(name)) {
      if (folders.pop() === undefined) return undefined;
    } else if (!/^[. ]*$/u.test(name)) folders.push(name);
  }
  return folders;
}

it('STO-02 a path that is taken leads to a place of its own inside the storage', async () => {
  let taken = 0;
  await fc.assert(
    fc.property(path, (text) => {
      if (!isVaultPath(text)) return;
      taken += 1;
      expect(resolved(text)?.join('/')).toBe(text);
    }),
    { numRuns: Math.max(2_000, fc.readConfigureGlobal().numRuns ?? 0) },
  );
  expect(taken).toBeGreaterThan(20);
});
