import { describe, expect, it } from 'vitest';
import { type Argon2idParameters, calibratedPasses, withinLimits } from './argon2id-parameters.ts';

const UNLOCK: Argon2idParameters = {
  memoryKiB: 131_072,
  passes: 3,
  lanes: 1,
  salt: new Uint8Array(16),
};

describe('the parameters of an unlock', () => {
  it('ENC-01: accepts 128 MiB, one lane, a salt of 16 bytes and 3 to 16 passes', () => {
    for (let passes = 3; passes <= 16; passes += 1) {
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
    { memoryKiB: 131_071 },
    { memoryKiB: 65_536 },
    { memoryKiB: 8 },
    { lanes: 0 },
    { salt: new Uint8Array(0) },
    { salt: new Uint8Array(15) },
  ])('ENC-01: refuses weakened Argon2id parameters: %o', (weakened) => {
    expect(withinLimits({ ...UNLOCK, ...weakened })).toBe(false);
  });

  it.each<Partial<Argon2idParameters>>([
    { passes: 17 },
    { passes: 2 ** 32 - 1 },
    { passes: Number.POSITIVE_INFINITY },
    { memoryKiB: 131_073 },
    { memoryKiB: 4 * 1024 * 1024 },
    { lanes: 2 },
    { salt: new Uint8Array(17) },
  ])('ENC-01: refuses oversized Argon2id parameters: %o', (oversized) => {
    expect(withinLimits({ ...UNLOCK, ...oversized })).toBe(false);
  });
});

describe('the calibration', () => {
  it.each([
    // 3 of the 5 passes that took 890 and 399 ms there (ADR-0012, M00-09i).
    ['Galaxy S21 FE', 577, 471, 5],
    ['iPad Air', 257, 213, 5],
    // Measured with 64 MiB only (M00-09f); twice the memory takes twice as long.
    ['laptop', 688, 526, 4],
    // 200 ms fixed and 250 ms for each pass: three fit, the fourth would take 1,200 ms.
    ['a slow phone', 950, 750, 3],
    ['a device that needs longer than a second for the minimum', 4_000, 3_500, 3],
    ['a worker that starts slowly', 2_000, 300, 3],
    ['a clock too coarse for the derivation', 1_000, 0, 5],
  ])('ENC-01: calibrates %s', (_, totalMs, deriveMs, passes) => {
    expect(calibratedPasses({ totalMs, deriveMs })).toBe(passes);
  });
});
