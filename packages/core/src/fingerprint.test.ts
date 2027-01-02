import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { fingerprint } from './fingerprint.ts';

it('M01-01c a text has the same fingerprint on every device and in every version', () => {
  // These are stored, so they must never change.
  expect(['', 'a', 'Was ist gerecht?', '😀'].map(fingerprint)).toMatchInlineSnapshot(`
    [
      "c0594aff68044e4a",
      "d28296fdc231f7fc",
      "5c57051965a4d78b",
      "d50fd5d3ffaef2bd",
    ]
  `);
});

it('M01-01c small changes of a text change its fingerprint', async () => {
  const texts = Array.from({ length: 20_000 }, (_, index) => [
    `x${String(index)}`,
    `${String(index)}x`,
  ]);
  expect(new Set(texts.flat().map(fingerprint)).size).toBe(40_000);
  await fc.assert(
    fc.property(fc.string(), fc.string(), (one, two) => {
      expect(fingerprint(one)).toMatch(/^[0-9a-f]{16}$/);
      expect(fingerprint(one) === fingerprint(two)).toBe(one === two);
    }),
  );
});
