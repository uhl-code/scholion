import { describe, expect, it } from 'vitest';
import { createId, isId } from './id.ts';
import { seededEnvironment } from './testing/index.ts';

const bytes = (...values: number[]) => ({ randomBytes: () => Uint8Array.from(values) });

describe('identifiers', () => {
  it('M01-01 an ID has its prefix and 40 random bits in lower-case Crockford base32', () => {
    expect(createId('blk', bytes(0, 0, 0, 0, 0), () => false)).toBe('blk-00000000');
    expect(createId('blk', bytes(255, 255, 255, 255, 255), () => false)).toBe('blk-zzzzzzzz');
    // 00000 00001 00010 00011 00100 00101 00110 00111
    expect(createId('sec', bytes(0x00, 0x44, 0x32, 0x14, 0xc7), () => false)).toBe('sec-01234567');
  });

  it('M01-01 an ID that the project already has is drawn again', () => {
    const draws = [1, 1, 2];
    const randomBytes = (): Uint8Array => Uint8Array.of(0, 0, 0, 0, draws.shift() ?? 0);
    const taken = new Set<string>(['blk-00000001']);
    expect(createId('blk', { randomBytes }, (id) => taken.has(id))).toBe('blk-00000002');
  });

  it('M01-01 a source that is not random ends in an error instead of a loop', () => {
    expect(() => createId('blk', bytes(0, 0, 0, 0, 0), () => true)).toThrow('not random');
  });

  it('M01-01 a seed gives the same IDs again, all of them different and of their kind', () => {
    const draw = (): string[] => {
      const environment = seededEnvironment(7);
      return Array.from({ length: 2_000 }, () => createId('snt', environment, () => false));
    };
    const ids = draw();
    expect(draw()).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => isId(id, 'snt'))).toBe(true);
  });

  it.each([
    ['another kind', 'sec-7hk2mn9q'],
    ['no prefix', '7hk2mn9q'],
    ['too short', 'blk-7hk2mn9'],
    ['too long', 'blk-7hk2mn9q0'],
    ['a letter Crockford leaves out', 'blk-7hk2mn9l'],
    ['upper case', 'blk-7HK2MN9Q'],
    ['a line behind it', 'blk-7hk2mn9q\n'],
    ['no text', 7],
  ])('M01-01 %s is not the ID of a sketch block', (_what, value) => {
    expect(isId(value, 'blk')).toBe(false);
    expect(isId('blk-7hk2mn9q', 'blk')).toBe(true);
  });
});
