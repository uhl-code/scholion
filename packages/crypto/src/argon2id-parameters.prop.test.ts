import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { calibratedPasses, withinLimits } from './argon2id-parameters.ts';
import { normalizePassphrase } from './passphrase.ts';

const salt = new Uint8Array(16);

it('ENC-01: calibrates to at most 10 passes, at least 3, and to the most that fit in a second', async () => {
  const duration = fc.double({ min: 0.01, max: 5_000, noNaN: true });
  await fc.assert(
    fc.property(duration, duration, (fixedMs, perPassMs) => {
      const passes = calibratedPasses({
        totalMs: fixedMs + 3 * perPassMs,
        deriveMs: 3 * perPassMs,
      });
      expect(Number.isInteger(passes) && passes >= 3 && passes <= 10).toBe(true);
      expect(withinLimits({ memoryKiB: 65_536, passes, lanes: 1, salt })).toBe(true);
      // A thousandth of a millisecond for the rounding of the sums.
      const unlockMs = (count: number): number => fixedMs + count * perPassMs;
      if (passes > 3) expect(unlockMs(passes)).toBeLessThan(1_000.001);
      if (passes < 10) expect(unlockMs(passes + 1)).toBeGreaterThan(999.999);
    }),
  );
});

it('ENC-01: accepts whole numbers of passes from 3 to 32 and nothing else', async () => {
  const passes = fc.oneof(fc.integer({ min: -5, max: 50 }), fc.integer(), fc.double());
  await fc.assert(
    fc.property(passes, (count) => {
      const parameters = { memoryKiB: 65_536, passes: count, lanes: 1, salt };
      expect(withinLimits(parameters)).toBe(Number.isInteger(count) && count >= 3 && count <= 32);
    }),
  );
});

it('ENC-02: a passphrase has one form, however its characters and spaces are written', async () => {
  const space = fc.constantFrom(
    ' ',
    '\u00A0',
    '\u2003',
    '\u202F',
    '\u3000',
    '  ',
    '\u200B ',
    ' \u200D',
  );
  const word = fc
    .string({ unit: 'grapheme', minLength: 1 })
    .filter((text) => !/\p{Zs}/u.test(text));
  await fc.assert(
    fc.property(fc.array(word, { minLength: 1 }), fc.array(space), (words, spaces) => {
      const plain = normalizePassphrase(words.join(' '));
      const typed = words.map((text, index) => {
        const form = index % 2 === 0 ? 'NFD' : 'NFC';
        return text.normalize(form) + (spaces[index] ?? ' ');
      });
      expect(normalizePassphrase(typed.join(''))).toBe(plain);
      expect(normalizePassphrase(plain)).toBe(plain);
    }),
  );
});
