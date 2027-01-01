// Environment variables of the test runs, checked before any test starts.
import type { FastCheckSettings } from '@scholion/test-utils/vitest-settings';
import { z } from 'zod';

const RUNS = z.string().regex(/^[1-9]\d{0,6}$/, 'a whole number from 1 to 9999999');
// fast-check seeds are 32-bit integers; it prints them signed.
const SEED = z
  .string()
  .regex(/^-?\d{1,10}$/, 'a whole number')
  .transform(Number)
  .refine((seed) => seed >= -(2 ** 31) && seed < 2 ** 32, 'a 32-bit whole number');

/**
 * FC_NUM_RUNS raises the runs per property (nightly runs); FC_SEED replays the seed of a failure.
 * Unset or empty variables keep fast-check's defaults.
 */
export function fastCheckSettings(
  env: Readonly<Record<string, string | undefined>>,
): FastCheckSettings {
  const runs = read('FC_NUM_RUNS', RUNS, env);
  const seed = read('FC_SEED', SEED, env);
  return {
    ...(runs === undefined ? {} : { numRuns: Number(runs) }),
    ...(seed === undefined ? {} : { seed }),
  };
}

/**
 * The time limit of a test in milliseconds. It ends a test that hangs and measures nothing: in CI,
 * where the tests of all packages share four cores, the same test takes two to ten times as long
 * from one run to the next, and Vitest's own 5 s failed tests that were right. A test that needs
 * more, or that is about speed, sets a limit of its own.
 */
export const TEST_TIMEOUT = 20_000;

/**
 * The time limit of a property in milliseconds. Vitest's 5 s are meant for one run of a test; a
 * nightly run repeats each property 10,000 times, on a machine whose speed varies by a factor of
 * three. A property whose single run takes longer than a few milliseconds sets a limit of its own.
 */
export function propertyTimeout({ numRuns = 100 }: FastCheckSettings): number {
  return 5_000 + numRuns * 20;
}

const SWITCH = z.enum(['0', '1'], { error: '0 or 1' });

/**
 * SCHOLION_VITEST_FIXTURES=1: the run takes the fixture files (`*.fixture.ts` …) instead of the
 * tests. Only the self-tests of the guards set it, for a nested run of this configuration.
 */
export function fixtureRun(env: Readonly<Record<string, string | undefined>>): boolean {
  return read('SCHOLION_VITEST_FIXTURES', SWITCH, env) === '1';
}

function read<T>(
  name: string,
  schema: z.ZodType<T, string>,
  env: Readonly<Record<string, string | undefined>>,
): T | undefined {
  const value = env[name];
  if (value === undefined || value === '') return undefined;
  const result = schema.safeParse(value);
  if (!result.success) {
    const expected = result.error.issues.map((issue) => issue.message).join('; ');
    throw new Error(`${name} must be ${expected}, not "${value}".`);
  }
  return result.data;
}
