import type { Environment } from '../environment.ts';

/** Seeded randomness (mulberry32) and a clock that stands still: a seed always gives the same. */
export function seededEnvironment(seed: number, now = Date.UTC(2027, 0, 2, 9)): Environment {
  let state = seed >>> 0;
  const nextByte = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 24;
  };
  return {
    randomBytes: (length) => Uint8Array.from({ length }, nextByte),
    now: () => now,
  };
}
