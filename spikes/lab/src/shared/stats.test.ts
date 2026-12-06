import { describe, expect, it } from 'vitest';
import { median, mibPerSecond, percentile, summarize } from './stats.ts';

describe('summaries of timings', () => {
  it('M00-15a median takes the middle value, or the mean of the middle two', () => {
    expect(median([1, 2, 9])).toBe(2);
    expect(median([1, 2, 4, 9])).toBe(3);
    expect(median([5])).toBe(5);
  });

  it('M00-15a p95 is the nearest-rank percentile', () => {
    const hundred = Array.from({ length: 100 }, (_, index) => index + 1);
    expect(percentile(hundred, 0.95)).toBe(95);
    const fifty = Array.from({ length: 50 }, (_, index) => index + 1);
    // Rank ceil(0.95 × 50) = 48: the two slowest runs are left out.
    expect(percentile(fifty, 0.95)).toBe(48);
    expect(percentile([7], 0.95)).toBe(7);
    expect(percentile([1, 2, 3], 0)).toBe(1);
  });

  it('M00-15a summarize sorts, rounds to microseconds and counts the runs', () => {
    expect(summarize([0.3, 0.1, 0.2000004, 0.4])).toEqual({
      runs: 4,
      meanMs: 0.25,
      medianMs: 0.25,
      p95Ms: 0.4,
      minMs: 0.1,
      maxMs: 0.4,
    });
  });

  it('M00-15a an empty series is refused instead of reported as zero', () => {
    expect(() => summarize([])).toThrow(RangeError);
    expect(() => median([])).toThrow(RangeError);
    expect(() => percentile([], 0.5)).toThrow(RangeError);
  });

  it('M00-15a throughput is MiB per second, and unknown for a duration of zero', () => {
    expect(mibPerSecond(1024 * 1024, 1)).toBe(1000);
    expect(mibPerSecond(1024 * 1024, 3)).toBe(333.3);
    expect(mibPerSecond(1024 * 1024, 0)).toBeNull();
    expect(mibPerSecond(1024 * 1024, Number.NaN)).toBeNull();
  });
});
