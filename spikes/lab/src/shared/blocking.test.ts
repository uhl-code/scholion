import { describe, expect, it } from 'vitest';
import { probeMainThread } from './blocking.ts';

/** A clock and a scheduler the test drives by hand. */
function manual(): {
  now: () => number;
  advance: (ms: number) => void;
  schedule: (callback: () => void) => void;
  runNext: () => void;
} {
  let time = 1000;
  const queue: (() => void)[] = [];
  return {
    now: () => time,
    advance: (ms) => {
      time += ms;
    },
    schedule: (callback) => queue.push(callback),
    runNext: () => queue.shift()?.(),
  };
}

describe('the main-thread probe', () => {
  it('M00-10 reports the longest gap between its ticks', () => {
    const clock = manual();
    const probe = probeMainThread(clock.now, clock.schedule);
    clock.advance(2);
    clock.runNext();
    clock.advance(45.5);
    clock.runNext();
    clock.advance(1);
    clock.runNext();
    expect(probe.stop()).toEqual({ longestBlockMs: 45.5, ticks: 3 });
  });

  it('M00-10 counts a block that lasts until it stops', () => {
    const clock = manual();
    const probe = probeMainThread(clock.now, clock.schedule);
    clock.advance(1);
    clock.runNext();
    clock.advance(80);
    expect(probe.stop()).toEqual({ longestBlockMs: 80, ticks: 1 });
  });

  it('M00-10 schedules nothing more once stopped', () => {
    const clock = manual();
    const probe = probeMainThread(clock.now, clock.schedule);
    probe.stop();
    clock.runNext();
    clock.advance(500);
    clock.runNext();
    expect(probe.stop().ticks).toBe(0);
  });
});
