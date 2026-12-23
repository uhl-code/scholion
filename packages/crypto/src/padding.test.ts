import { describe, expect, it } from 'vitest';
import { paddedLength } from './padding.ts';

describe('Padmé', () => {
  it.each([
    [8, 8],
    [9, 10],
    [47, 48],
    [1_000, 1_024],
    [65_536, 65_536],
    [65_537, 67_584],
    [150_008, 151_552],
    // Behind 32 bits, where bit operations would fail.
    [2 ** 32, 2 ** 32],
    [2 ** 32 + 1, 2 ** 32 + 2 ** 26],
    [2 ** 40 - 1, 2 ** 40],
  ])('ENC-01: pads %i bytes to %i', (length, padded) => {
    expect(paddedLength(length)).toBe(padded);
  });

  it('ENC-01: never shortens, adds at most 12 % and leaves a padded length alone', () => {
    const wrong: number[] = [];
    for (let length = 8; length < 200_000; length += 1) {
      const padded = paddedLength(length);
      const fits = padded >= length && padded <= length * 1.12;
      if (!fits || paddedLength(padded) !== padded) wrong.push(length);
    }
    expect(wrong).toEqual([]);
  });
});
