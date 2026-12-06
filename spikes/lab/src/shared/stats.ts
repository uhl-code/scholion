// Summaries of measured durations, in the form a pasted result reports them.

/** One series of durations in milliseconds, rounded to microseconds. */
export interface Timing {
  readonly runs: number;
  readonly meanMs: number;
  readonly medianMs: number;
  /** Nearest-rank 95th percentile: the slowest run but the slowest 5 %. */
  readonly p95Ms: number;
  readonly minMs: number;
  readonly maxMs: number;
}

const MIB = 1024 * 1024;

/** Milliseconds to three decimals: finer than any browser's timer, shorter to paste. */
const microseconds = (ms: number): number => Math.round(ms * 1000) / 1000;

function sample(sorted: readonly number[], index: number): number {
  const value = sorted[index];
  if (value === undefined) throw new RangeError(`no sample at ${String(index)}`);
  return value;
}

/** Nearest-rank percentile of samples sorted in ascending order; `fraction` from 0 to 1. */
export function percentile(sorted: readonly number[], fraction: number): number {
  if (sorted.length === 0) throw new RangeError('no samples');
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil(fraction * sorted.length)));
  return sample(sorted, rank - 1);
}

/** Median of samples sorted in ascending order: the mean of the middle two for an even count. */
export function median(sorted: readonly number[]): number {
  if (sorted.length === 0) throw new RangeError('no samples');
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sample(sorted, middle)
    : (sample(sorted, middle - 1) + sample(sorted, middle)) / 2;
}

export function summarize(samplesMs: readonly number[]): Timing {
  if (samplesMs.length === 0) throw new RangeError('no samples');
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const total = sorted.reduce((sum, value) => sum + value, 0);
  return {
    runs: sorted.length,
    meanMs: microseconds(total / sorted.length),
    medianMs: microseconds(median(sorted)),
    p95Ms: microseconds(percentile(sorted, 0.95)),
    minMs: microseconds(sample(sorted, 0)),
    maxMs: microseconds(sample(sorted, sorted.length - 1)),
  };
}

/**
 * Throughput in MiB per second, to one decimal; `null` when the duration is zero, which a coarse
 * timer reports for work faster than its resolution.
 */
export function mibPerSecond(bytes: number, ms: number): number | null {
  if (!(ms > 0)) return null;
  return Math.round((bytes / MIB / (ms / 1000)) * 10) / 10;
}
