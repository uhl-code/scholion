import { describe, expect, it } from 'vitest';
import { countWords, createRandom, sentenceWords } from './random.ts';

describe('seeded randomness', () => {
  it('M00-10 gives the same sequence for the same seed and another for another seed', () => {
    const draw = (seed: number): number[] => {
      const random = createRandom(seed);
      return Array.from({ length: 20 }, () => random.next());
    };
    expect(draw(42)).toEqual(draw(42));
    expect(draw(42)).not.toEqual(draw(43));
    for (const value of draw(1)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('M00-10 draws integers within both bounds', () => {
    const random = createRandom(5);
    const seen = new Set(Array.from({ length: 500 }, () => random.int(2, 6)));
    expect([...seen].sort()).toEqual([2, 3, 4, 5, 6]);
  });

  it('M00-10 makes IDs in the format of data-model.md and peers below 2^63', () => {
    const random = createRandom(9);
    for (let index = 0; index < 200; index++) {
      expect(random.id('snt')).toMatch(/^snt-[0-9abcdefghjkmnpqrstvwxyz]{8}$/);
      const peer = random.peer();
      expect(peer).toBeGreaterThanOrEqual(0n);
      expect(peer).toBeLessThan(2n ** 63n);
    }
  });

  it('M00-10 writes sentences of 8 to 30 words that start with a capital', () => {
    const random = createRandom(3);
    for (let index = 0; index < 100; index++) {
      const words = sentenceWords(random);
      expect(words.length).toBeGreaterThanOrEqual(8);
      expect(words.length).toBeLessThanOrEqual(30);
      const first = words[0] ?? '';
      expect(first.charAt(0)).toBe(first.charAt(0).toUpperCase());
    }
    expect(sentenceWords(random, 0)).toEqual([]);
    expect(sentenceWords(random, 3)).toHaveLength(3);
  });

  it('M00-10 counts words between white space', () => {
    expect(countWords('Die Frage ist offen. ')).toBe(4);
    expect(countWords('  § 242  BGB ')).toBe(3);
    expect(countWords('')).toBe(0);
  });
});
