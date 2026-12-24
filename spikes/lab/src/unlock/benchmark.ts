// How long an unlock and an encrypted change take on a device (M00-09h, ADR-0012), with the code of
// the app. The numbers settle whether Argon2id gets 128 MiB instead of more passes.
import type { ResultTable } from '../shared/page.ts';
import { summarize, type Timing } from '../shared/stats.ts';
import { DERIVATIONS, KEY_FILES } from './known.ts';
import type { Ask } from './protocol.ts';

export interface UnlockSettings {
  /** Of every unlock and derivation. */
  readonly runs: number;
  /** Of each size. */
  readonly files: number;
}

export const UNLOCK_DEFAULTS: UnlockSettings = { runs: 5, files: 200 };

/** The defaults, or `?runs=1` for the end-to-end test; no other number, so that no link runs for ever. */
export const settingsFrom = (search: string): UnlockSettings =>
  new URLSearchParams(search).get('runs') === '1' ? { runs: 1, files: 20 } : UNLOCK_DEFAULTS;

/**
 * The largest of the 500 update files of the 300-page project (2.1 KB, ADR-0003), and one that fills
 * a segment, as a long pasted text would.
 */
export const FILE_SIZES = [2_100, 65_000] as const;

/** The budgets of docs/tech/quality.md. */
const UNLOCK_LIMIT_MS = 1_500;
const FILE_LIMIT_MS = 2;

interface Outcome {
  readonly total: Timing | null;
  /** What went wrong first; the step is not tried again. */
  readonly error: string | null;
}

export interface UnlockResults {
  readonly settings: UnlockSettings;
  /** `unlock` of packages/crypto, from the passphrase to the project key. */
  readonly unlocks: readonly (Outcome & { readonly memoryKiB: number; readonly passes: number })[];
  /** Argon2id in its worker alone: 64 MiB against 128 MiB. */
  readonly derivations: readonly (Outcome & {
    readonly memoryKiB: number;
    readonly passes: number;
    /** Without starting and loading the worker. */
    readonly derive: Timing | null;
  })[];
  readonly files: readonly (Outcome & { readonly bytes: number })[];
}

export interface UnlockEnvironment {
  readonly ask: Ask;
  readonly progress?: (note: string) => void;
}

interface Sample {
  readonly totalMs: number;
  readonly deriveMs?: number;
}

interface Step {
  readonly memoryKiB: number;
  readonly passes: number;
  readonly note: string;
  readonly take: () => Promise<Sample>;
  readonly samples: Sample[];
  error: string | null;
}

const mebibytes = (memoryKiB: number): string => `${String(memoryKiB / 1024)} MiB`;

export async function benchmarkUnlock(
  settings: UnlockSettings,
  { ask, progress }: UnlockEnvironment,
): Promise<UnlockResults> {
  if (!(settings.runs >= 1 && settings.files >= 1)) throw new RangeError('runs must be positive');
  const step = (
    work: { readonly memoryKiB: number; readonly passes: number },
    what: string,
    take: () => Promise<Sample>,
  ): Step => ({
    memoryKiB: work.memoryKiB,
    passes: work.passes,
    note: `${what}, ${mebibytes(work.memoryKiB)}, ${String(work.passes)} passes`,
    take,
    samples: [],
    error: null,
  });
  const unlocks = KEY_FILES.map(({ passphrase }) =>
    step(passphrase, 'Unlock', () => ask({ kind: 'unlock', passes: passphrase.passes })),
  );
  const derivations = DERIVATIONS.map(({ memoryKiB, passes }) =>
    step({ memoryKiB, passes }, 'Argon2id', () => ask({ kind: 'derive', memoryKiB, passes })),
  );

  // Round by round, so that a device that slows down as it warms up slows every step alike.
  for (let run = 1; run <= settings.runs; run += 1) {
    for (const each of [...unlocks, ...derivations]) {
      if (each.error !== null) continue;
      progress?.(`Run ${String(run)} of ${String(settings.runs)}: ${each.note}…`);
      try {
        each.samples.push(await each.take());
      } catch (error) {
        each.error = String(error);
      }
    }
  }

  const files: (Outcome & { readonly bytes: number })[] = [];
  for (const bytes of FILE_SIZES) {
    progress?.(`Encrypting ${String(settings.files)} files of ${kilobytes(bytes)}…`);
    try {
      const { eachMs } = await ask({ kind: 'seal', bytes, files: settings.files });
      files.push({ bytes, total: summarize(eachMs), error: null });
    } catch (error) {
      files.push({ bytes, total: null, error: String(error) });
    }
  }

  const timing = ({ samples, error }: Step, pick: (sample: Sample) => number): Timing | null =>
    error === null ? summarize(samples.map(pick)) : null;
  const outcome = (each: Step): UnlockResults['unlocks'][number] => ({
    memoryKiB: each.memoryKiB,
    passes: each.passes,
    total: timing(each, ({ totalMs }) => totalMs),
    error: each.error,
  });
  return {
    settings,
    unlocks: unlocks.map(outcome),
    derivations: derivations.map((each) => ({
      ...outcome(each),
      derive: timing(each, ({ deriveMs }) => deriveMs ?? 0),
    })),
    files,
  };
}

const kilobytes = (bytes: number): string => `${String(bytes / 1000)} KB`;

export function unlockTable({ settings, ...results }: UnlockResults): ResultTable {
  const row = (name: string, { total, error }: Outcome, digits: number, limit: string): string[] =>
    error === null
      ? [name, ...[total?.medianMs, total?.maxMs].map((ms) => ms?.toFixed(digits) ?? '–'), limit]
      : [name, '–', '–', error];
  const unlockLimit = UNLOCK_LIMIT_MS.toLocaleString('en');
  return {
    caption: `${String(settings.runs)} runs, ${String(settings.files)} files of each size; times in ms`,
    head: ['Step', 'Median', 'Slowest', 'Limit'],
    rows: [
      ...results.unlocks.map((each) => row(`Unlock, ${work(each)}`, each, 0, unlockLimit)),
      // Nearly all of an unlock, so the same limit counts.
      ...results.derivations.map((each) =>
        row(`Argon2id alone, ${work(each)}`, each, 0, unlockLimit),
      ),
      ...results.files.map((each) =>
        row(`Encrypt ${kilobytes(each.bytes)}`, each, 2, String(FILE_LIMIT_MS)),
      ),
    ],
  };
}

const work = (each: { readonly memoryKiB: number; readonly passes: number }): string =>
  `${mebibytes(each.memoryKiB)}, ${String(each.passes)} passes`;
