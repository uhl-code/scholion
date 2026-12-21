import { describe, expect, it } from 'vitest';
import { summarizeEvents, type TimedEvent } from './hand.ts';

const event = (name: string, interactionId: number, duration: number): TimedEvent => ({
  name,
  interactionId,
  duration,
});

describe('Event Timing of what was typed', () => {
  it('M00-11a a keystroke is as slow as its slowest event', () => {
    const entries = [event('keydown', 7, 24), event('input', 7, 32), event('keypress', 7, 16)];
    expect(summarizeEvents(entries, 1)).toEqual({ p95Ms: 32, latencies: { '32': 1 } });
  });

  it('M00-11a releasing a key is not writing: its frame may hold the next character', () => {
    const entries = [event('keydown', 7, 24), event('keyup', 7, 48), event('keyup', 8, 48)];
    expect(summarizeEvents(entries, 1)).toEqual({ p95Ms: 24, latencies: { '24': 1 } });
  });

  it('M00-11a keystrokes that were not reported rank below the others', () => {
    const slow = (count: number): TimedEvent[] =>
      Array.from({ length: count }, (_, index) => event('keydown', index + 1, 40));
    // The 95th of 100: the slowest five are beyond it, the sixth is it.
    expect(summarizeEvents(slow(5), 100)?.p95Ms).toBe(0);
    expect(summarizeEvents(slow(6), 100)?.p95Ms).toBe(40);
    expect(summarizeEvents([], 100)).toEqual({ p95Ms: 0, latencies: {} });
  });

  it('M00-11a taps, and events of no interaction, are not typing', () => {
    const entries = [event('click', 3, 104), event('pointerup', 3, 104), event('keydown', 0, 64)];
    expect(summarizeEvents(entries, 10)).toEqual({ p95Ms: 0, latencies: {} });
  });

  it('M00-11a says nothing without a keystroke', () => {
    expect(summarizeEvents([event('keydown', 1, 24)], 0)).toBeNull();
  });
});
