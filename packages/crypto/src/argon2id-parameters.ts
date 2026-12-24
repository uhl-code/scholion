// How much work a passphrase costs (docs/tech/encryption.md#cryptography): the limits an unlock
// accepts and the calibration when a passphrase is set.
import type { Bytes } from './result.ts';

export const MEMORY_KIB = 64 * 1024;
export const LANES = 1;
export const ARGON2ID_SALT_BYTES = 16;
export const MIN_PASSES = 3;
/** What the reference phone does in about one second; every device of the author has to unlock. */
export const MAX_CALIBRATED_PASSES = 10;
/** Leaves room for the ceiling of the calibration to rise with the devices. */
export const MAX_PASSES = 32;
const TARGET_MS = 1_000;

export interface Argon2idParameters {
  readonly memoryKiB: number;
  readonly passes: number;
  readonly lanes: number;
  readonly salt: Bytes;
}

/** How long one unlock took. */
export interface Timing {
  /** From starting the worker to its answer. */
  readonly totalMs: number;
  /** The derivation alone. */
  readonly deriveMs: number;
}

/**
 * Parameters come from a file that others may have changed, and nothing has authenticated them
 * before the derivation: too little work would weaken the passphrase, too much would never end.
 */
export function withinLimits({ memoryKiB, passes, lanes, salt }: Argon2idParameters): boolean {
  return (
    memoryKiB === MEMORY_KIB &&
    lanes === LANES &&
    Number.isInteger(passes) &&
    passes >= MIN_PASSES &&
    passes <= MAX_PASSES &&
    salt.length === ARGON2ID_SALT_BYTES
  );
}

/** The most passes that keep an unlock within the target, from one with {@link MIN_PASSES}. */
export function calibratedPasses({ totalMs, deriveMs }: Timing): number {
  // A clock too coarse to see the derivation says that it was fast.
  if (deriveMs <= 0) return MAX_CALIBRATED_PASSES;
  const perPassMs = deriveMs / MIN_PASSES;
  const fixedMs = totalMs - deriveMs;
  const passes = Math.floor((TARGET_MS - fixedMs) / perPassMs);
  return Math.min(MAX_CALIBRATED_PASSES, Math.max(MIN_PASSES, passes));
}
