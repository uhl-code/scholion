// Compares the Argon2id builds on a device (M00-09a, ADR-0012): first whether each computes known
// tags, then how long an unlock takes, every time in a fresh worker as in the app.
import type { ResultTable } from '../shared/page.ts';
import { summarize, type Timing } from '../shared/stats.ts';
import type { DeriveInWorker, Timed } from './derive.ts';
import { BUILD_NAMES, type BuildName, KEYED } from './protocol.ts';
import { RFC_9106, SMALL_VECTORS, UNLOCK, type Vector } from './vectors.ts';

export interface BuildResult {
  readonly build: BuildName;
  /** `null`: the build cannot take the vector's associated data. */
  readonly rfc9106: boolean | null;
  /** From starting the worker to its answer; `null` when the build failed. */
  readonly total: Timing | null;
  readonly load: Timing | null;
  readonly derive: Timing | null;
  /** The first failure, which ends the build's runs; the other builds go on. */
  readonly error: string | null;
}

export interface Argon2idResults {
  readonly memoryKiB: number;
  readonly passes: number;
  readonly lanes: number;
  readonly runs: number;
  readonly builds: readonly BuildResult[];
}

export interface Argon2idSettings {
  readonly runs: number;
  /** What an unlock derives; tests take a cheaper one. */
  readonly unlock: Vector;
}

export const ARGON2ID_DEFAULTS: Argon2idSettings = { runs: 5, unlock: UNLOCK };

/** The defaults, or `?runs=1` for the end-to-end test; no other number, so that no link runs for ever. */
export const settingsFrom = (search: string): Argon2idSettings =>
  new URLSearchParams(search).get('runs') === '1'
    ? { ...ARGON2ID_DEFAULTS, runs: 1 }
    : ARGON2ID_DEFAULTS;

export interface Argon2idEnvironment {
  readonly derive: DeriveInWorker;
  readonly progress?: (note: string) => void;
}

interface State {
  readonly build: BuildName;
  rfc9106: boolean | null;
  readonly times: Timed[];
  error: string | null;
}

export async function benchmarkArgon2id(
  { runs, unlock }: Argon2idSettings,
  { derive, progress }: Argon2idEnvironment,
): Promise<Argon2idResults> {
  if (!(runs >= 1)) throw new RangeError('runs must be positive');
  const checked = async (build: BuildName, { name, input, tag }: Vector): Promise<Timed> => {
    const timed = await derive({ build, input });
    if (timed.tag !== tag) throw new Error(`wrong tag for "${name}": ${timed.tag}`);
    return timed;
  };
  const states: State[] = BUILD_NAMES.map((build) => ({
    build,
    rfc9106: null,
    times: [],
    error: null,
  }));
  const each = async (step: (state: State) => Promise<void>): Promise<void> => {
    for (const state of states) {
      if (state.error !== null) continue;
      try {
        await step(state);
      } catch (error) {
        state.error = String(error);
      }
    }
  };

  progress?.('Checking known answers…');
  await each(async (state) => {
    if (KEYED.has(state.build)) {
      state.rfc9106 = false;
      await checked(state.build, RFC_9106);
      state.rfc9106 = true;
    }
    for (const vector of SMALL_VECTORS) await checked(state.build, vector);
  });
  // Round by round, so that a device that slows down as it warms up slows every build alike.
  for (let run = 1; run <= runs; run++) {
    await each(async (state) => {
      progress?.(`Run ${String(run)} of ${String(runs)}: ${state.build}…`);
      state.times.push(await checked(state.build, unlock));
    });
  }

  const { memoryKiB, passes, lanes } = unlock.input;
  return {
    memoryKiB,
    passes,
    lanes,
    runs,
    builds: states.map(({ build, rfc9106, times, error }) => {
      const timing = (pick: (timed: Timed) => number): Timing | null =>
        error === null ? summarize(times.map(pick)) : null;
      return {
        build,
        rfc9106,
        total: timing(({ totalMs }) => totalMs),
        load: timing(({ loadMs }) => loadMs),
        derive: timing(({ deriveMs }) => deriveMs),
        error,
      };
    }),
  };
}

const milliseconds = (value: number | undefined): string => value?.toFixed(0) ?? '–';

export function argon2idTable(results: Argon2idResults): ResultTable {
  const passes = results.passes === 1 ? '1 pass' : `${String(results.passes)} passes`;
  const lanes = results.lanes === 1 ? '1 lane' : `${String(results.lanes)} lanes`;
  return {
    caption: `Argon2id with ${String(results.memoryKiB / 1024)} MiB, ${passes}, ${lanes}; ${String(results.runs)} runs, median times in ms`,
    head: ['Build', 'Unlock', 'Slowest', 'Load', 'Derive', 'RFC 9106', 'Keys'],
    rows: results.builds.map(({ build, rfc9106, total, load, derive, error }) => [
      build,
      milliseconds(total?.medianMs),
      milliseconds(total?.maxMs),
      milliseconds(load?.medianMs),
      milliseconds(derive?.medianMs),
      rfc9106 === null ? 'not possible' : rfc9106 ? 'yes' : 'no',
      error ?? 'correct',
    ]),
  };
}
