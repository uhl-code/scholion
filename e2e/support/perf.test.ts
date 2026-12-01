import type { Page } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { interactionPercentile, interactions, throttleCpu } from './perf.ts';

describe('interaction timings', () => {
  it('M00-13b an interaction is as slow as its slowest event', () => {
    const entry = (name: string, startTime: number, duration: number, processing: number) => ({
      name,
      interactionId: 7,
      startTime,
      duration,
      processingStart: startTime + 4,
      processingEnd: startTime + 4 + processing,
    });
    expect(
      interactions([entry('pointerup', 100, 24, 3), entry('pointerdown', 50, 40, 10)]),
    ).toEqual([
      { events: ['pointerdown', 'pointerup'], latency: 40, inputDelay: 4, processing: 13 },
    ]);
  });

  it('M00-13b unreported interactions rank below every reported one', () => {
    // 20 interactions, 3 of them slow: p75 falls among the fast ones, p95 on the second slowest.
    expect(interactionPercentile([40, 120, 24], 20, 75)).toBe(0);
    expect(interactionPercentile([40, 120, 24], 20, 90)).toBe(24);
    expect(interactionPercentile([40, 120, 24], 20, 95)).toBe(40);
    expect(interactionPercentile([40, 120, 24], 20, 100)).toBe(120);
    expect(interactionPercentile([], 5, 95)).toBe(0);
  });

  it('M00-13b a percentile refuses counts that cannot be', () => {
    expect(() => interactionPercentile([20, 30], 1, 50)).toThrow('cannot be among');
    expect(() => interactionPercentile([], 0, 50)).toThrow('at least one');
    expect(() => interactionPercentile([], 4, 0)).toThrow('(0, 100]');
  });

  it('M00-13b CPU throttling refuses engines without the DevTools Protocol', async () => {
    const page = {
      context: () => ({ browser: () => ({ browserType: () => ({ name: () => 'firefox' }) }) }),
    } as unknown as Page;
    await expect(throttleCpu(page, 4)).rejects.toThrow('this page runs in firefox');
  });
});
