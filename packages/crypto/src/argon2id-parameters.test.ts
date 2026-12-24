import { describe, expect, it } from 'vitest';
import { type Argon2idParameters, calibratedPasses, withinLimits } from './argon2id-parameters.ts';

const UNLOCK: Argon2idParameters = {
  memoryKiB: 65_536,
  passes: 3,
  lanes: 1,
  salt: new Uint8Array(16),
};

describe('the parameters of an unlock', () => {
  it('ENC-01: accepts 64 MiB, one lane, a salt of 16 bytes and 3 to 32 passes', () => {
    for (let passes = 3; passes <= 32; passes += 1) {
      expect(withinLimits({ ...UNLOCK, passes })).toBe(true);
    }
  });

  it.each<Partial<Argon2idParameters>>([
    { passes: 2 },
    { passes: 1 },
    { passes: 0 },
    { passes: -3 },
    // hash-wasm would keep 32 bits of these: no pass at all, and 3.
    { passes: 2 ** 32 },
    { passes: 2 ** 32 + 3 },
    { passes: 3.5 },
    { passes: Number.NaN },
    { memoryKiB: 65_535 },
    { memoryKiB: 8 },
    { lanes: 0 },
    { salt: new Uint8Array(0) },
    { salt: new Uint8Array(15) },
  ])('ENC-01: refuses weakened Argon2id parameters: %o', (weakened) => {
    expect(withinLimits({ ...UNLOCK, ...weakened })).toBe(false);
  });

  it.each<Partial<Argon2idParameters>>([
    { passes: 33 },
    { passes: 2 ** 32 - 1 },
    { passes: Number.POSITIVE_INFINITY },
    { memoryKiB: 65_537 },
    { memoryKiB: 4 * 1024 * 1024 },
    { lanes: 2 },
    { salt: new Uint8Array(17) },
  ])('ENC-01: refuses oversized Argon2id parameters: %o', (oversized) => {
    expect(withinLimits({ ...UNLOCK, ...oversized })).toBe(false);
  });
});

describe('the calibration', () => {
  it.each([
    // The medians of ADR-0012 (M00-09f), each from an unlock with 3 passes.
    ['Galaxy S21 FE', 395, 254, 10],
    ['iPad Air', 200, 117, 10],
    ['laptop', 425, 263, 9],
    // 200 ms fixed and 250 ms for each pass: three fit, the fourth would take 1,200 ms.
    ['a slow phone', 950, 750, 3],
    ['a device that needs longer than a second for the minimum', 4_000, 3_500, 3],
    ['a worker that starts slowly', 2_000, 300, 3],
    ['a clock too coarse for the derivation', 1_000, 0, 10],
  ])('ENC-01: calibrates %s', (_, totalMs, deriveMs, passes) => {
    expect(calibratedPasses({ totalMs, deriveMs })).toBe(passes);
  });
});
