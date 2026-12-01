// Measurement helpers for the specs in e2e/perf/ (docs/tech/quality.md#performance-tests):
// interaction latency from the Event Timing API, and CPU throttling through the Chrome DevTools
// Protocol, which only Chromium has.
import type { Page } from '@playwright/test';

/**
 * The smallest `durationThreshold` the Event Timing API accepts: an interaction that is faster is
 * never reported. Every latency budget in quality.md is at least this, so "not reported" is all a
 * budget needs to know.
 */
export const EVENT_TIMING_THRESHOLD_MS = 16;

/** The key on the page's global object under which the observer keeps what it saw. */
const STORE = '__scholionEventTiming';

/** One interaction (a tap, a click, a key press) slower than the threshold. */
export interface Interaction {
  /** The interaction's events in order of dispatch, such as `pointerdown`, `pointerup`, `click`. */
  readonly events: readonly string[];
  /** From the input to the next paint after its slowest event (as interaction to next paint). */
  readonly latency: number;
  /** From the input until its first handler ran. */
  readonly inputDelay: number;
  /** Time spent in handlers, summed over the interaction's events. */
  readonly processing: number;
}

export interface InteractionTimings {
  /** False where the browser has no Event Timing; then nothing was measured. */
  readonly supported: boolean;
  /** All interactions so far, fast ones included, where the browser counts them (`performance.interactionCount`). */
  readonly count: number | undefined;
  /** The interactions at or above the threshold, in order. */
  readonly slow: readonly Interaction[];
}

export interface InteractionWatch {
  /** What the page's current document reported so far, after the pending entries have arrived. */
  take(): Promise<InteractionTimings>;
}

interface Entry {
  readonly name: string;
  readonly interactionId: number;
  readonly startTime: number;
  readonly duration: number;
  readonly processingStart: number;
  readonly processingEnd: number;
}

/**
 * Observes Event Timing in every document the page loads from now on, from its very start; call it
 * before `page.goto`.
 */
export async function watchInteractions(page: Page): Promise<InteractionWatch> {
  await page.addInitScript(
    ({ store, threshold }) => {
      const entries: Entry[] = [];
      const supported = PerformanceObserver.supportedEntryTypes.includes('event');
      const keep = (list: PerformanceEntryList): void => {
        for (const entry of list as PerformanceEventTiming[]) {
          if (entry.interactionId > 0) {
            const { name, interactionId, startTime, duration, processingStart, processingEnd } =
              entry;
            entries.push({
              name,
              interactionId,
              startTime,
              duration,
              processingStart,
              processingEnd,
            });
          }
        }
      };
      const observer = supported
        ? new PerformanceObserver((list) => {
            keep(list.getEntries());
          })
        : undefined;
      // Event Timing's own option, which TypeScript's DOM types do not list yet.
      const init: PerformanceObserverInit & { durationThreshold: number } = {
        type: 'event',
        buffered: true,
        durationThreshold: threshold,
      };
      observer?.observe(init);
      Object.defineProperty(globalThis, store, {
        value: {
          supported,
          entries,
          flush: () => {
            if (observer !== undefined) keep(observer.takeRecords());
          },
        },
      });
    },
    { store: STORE, threshold: EVENT_TIMING_THRESHOLD_MS },
  );
  return {
    async take() {
      const { supported, count, entries } = await page.evaluate(async (store) => {
        const watch = (globalThis as unknown as Record<string, unknown>)[store] as
          { supported: boolean; entries: Entry[]; flush: () => void } | undefined;
        if (watch === undefined) throw new Error('watchInteractions was called after page.goto.');
        // An entry is ready once the next frame after its event has been presented.
        for (let frame = 0; frame < 3; frame += 1) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
        watch.flush();
        const { interactionCount } = performance as { interactionCount?: number };
        return { supported: watch.supported, count: interactionCount, entries: [...watch.entries] };
      }, STORE);
      return { supported, count, slow: interactions(entries) };
    },
  };
}

/** Groups entries by interaction; an interaction is as slow as its slowest event. */
export function interactions(entries: readonly Entry[]): Interaction[] {
  const byId = new Map<number, Entry[]>();
  for (const entry of entries) {
    byId.set(entry.interactionId, [...(byId.get(entry.interactionId) ?? []), entry]);
  }
  return [...byId.values()].map((events) => {
    const ordered = events.toSorted((a, b) => a.processingStart - b.processingStart);
    const first = ordered[0];
    if (first === undefined) throw new Error('An interaction without events.');
    return {
      events: ordered.map(({ name }) => name),
      latency: Math.max(...ordered.map(({ duration }) => duration)),
      inputDelay: first.processingStart - first.startTime,
      processing: ordered.reduce(
        (sum, { processingStart, processingEnd }) => sum + processingEnd - processingStart,
        0,
      ),
    };
  });
}

/**
 * The nearest-rank percentile `p` of the latencies of `count` interactions, of which only the
 * `slow` ones were reported. The others were faster than the threshold and rank below every
 * reported one; when the percentile falls among them, the result is 0 ("under 16 ms").
 */
export function interactionPercentile(slow: readonly number[], count: number, p: number): number {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`A percentile needs at least one interaction, not ${String(count)}.`);
  }
  if (slow.length > count) {
    throw new Error(`${String(slow.length)} slow interactions cannot be among ${String(count)}.`);
  }
  if (!(p > 0 && p <= 100)) throw new Error(`A percentile lies in (0, 100], not ${String(p)}.`);
  const rank = Math.ceil((p / 100) * count);
  const fast = count - slow.length;
  if (rank <= fast) return 0;
  return slow.toSorted((a, b) => a - b)[rank - fast - 1] ?? 0;
}

/**
 * Slows the page's main thread `rate` times, as a slower device would run it. Chromium only:
 * the DevTools Protocol's `Emulation.setCPUThrottlingRate` has no counterpart in Firefox or WebKit.
 */
export async function throttleCpu(page: Page, rate: number): Promise<void> {
  const engine = page.context().browser()?.browserType().name();
  if (engine !== 'chromium') {
    throw new Error(
      `CPU throttling needs Chromium's DevTools Protocol; this page runs in ${engine ?? 'an unknown browser'}.`,
    );
  }
  if (!(rate >= 1)) throw new Error(`The throttling rate is 1 or more, not ${String(rate)}.`);
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate });
}
