// Typing by hand (M00-11a): what a person's keystrokes cost, from the key to the screen. Event
// Timing says it as the budget of quality.md asks, in steps of 8 ms and only from 16 ms on; next to
// it the page takes its own times, which have the clock's full resolution: until the character is
// in the editor and in Loro, and until the frame that shows it.
import { summarize, type Timing } from '../shared/stats.ts';

/** Event Timing's smallest threshold; a faster interaction is never reported. */
const THRESHOLD_MS = 16;

/**
 * The events that write a character, on a keyboard, an on-screen keyboard and in a composition.
 * Not `keyup`: who types fast releases a key just before pressing the next one, so its time to the
 * next frame holds the next character's work.
 */
const KEY_EVENTS: ReadonlySet<string> = new Set([
  'keydown',
  'keypress',
  'beforeinput',
  'input',
  'compositionstart',
  'compositionupdate',
  'compositionend',
]);

export interface TimedEvent {
  readonly name: string;
  readonly interactionId: number;
  readonly duration: number;
}

export interface EventTimingSummary {
  /** p95 over all keystrokes in milliseconds; 0 when it lies under 16 ms, which is not reported. */
  readonly p95Ms: number;
  /** How many interactions took so long, by milliseconds; Event Timing rounds to 8. */
  readonly latencies: Readonly<Record<string, number>>;
}

/**
 * Event Timing's entries as one latency per keystroke – its slowest event – among `keystrokes`,
 * of which the ones under 16 ms were not reported. `null` where nothing can be said: no keystroke,
 * or a browser that does not group events into interactions.
 */
export function summarizeEvents(
  entries: readonly TimedEvent[],
  keystrokes: number,
): EventTimingSummary | null {
  if (keystrokes === 0) return null;
  const slowest = new Map<number, number>();
  for (const { name, interactionId, duration } of entries) {
    if (interactionId === 0 || !KEY_EVENTS.has(name)) continue;
    slowest.set(interactionId, Math.max(slowest.get(interactionId) ?? 0, duration));
  }
  const slow = [...slowest.values()].filter((ms) => ms >= THRESHOLD_MS).sort((a, b) => a - b);
  // A key without text (Shift, an arrow) is an interaction, too, but no keystroke counted here.
  const count = Math.max(keystrokes, slow.length);
  const rank = Math.ceil(0.95 * count);
  const latencies: Record<string, number> = {};
  for (const ms of slow) latencies[String(ms)] = (latencies[String(ms)] ?? 0) + 1;
  return { p95Ms: slow[rank - (count - slow.length) - 1] ?? 0, latencies };
}

export interface HandTiming {
  readonly keystrokes: number;
  /** From the key until the character is in the editor and in Loro; `null` without keystrokes. */
  readonly handled: Timing | null;
  /** From the key until the frame after it was painted, the wait for that frame included. */
  readonly painted: Timing | null;
  /** `null` where the browser has no Event Timing for keys. */
  readonly eventTiming: EventTimingSummary | null;
}

export interface TypingWatch {
  readonly stop: () => Promise<HandTiming>;
}

export interface WatchEnvironment {
  readonly now: () => number;
  /** Runs `callback` in a task of its own, right after the current frame's painting. */
  readonly schedule: (callback: () => void) => void;
}

/** Watches what is typed into `element` until `stop`. */
export function watchTyping(element: HTMLElement, environment: WatchEnvironment): TypingWatch {
  const { now, schedule } = environment;
  const handled: number[] = [];
  const painted: number[] = [];
  const entries: TimedEvent[] = [];
  let pressed: number | undefined;
  let pending = Promise.resolve();

  const press = (event: Event): void => {
    pressed ??= event.timeStamp;
  };
  const forget = (): void => {
    pressed = undefined;
  };
  const input = (event: Event): void => {
    const start = pressed ?? event.timeStamp;
    pressed = undefined;
    // After ProseMirror's MutationObserver, whose microtask the change of the DOM queued before.
    queueMicrotask(() => {
      handled.push(now() - start);
    });
    pending = new Promise((resolve) => {
      requestAnimationFrame(() => {
        schedule(() => {
          painted.push(now() - start);
          resolve();
        });
      });
    });
  };
  // Capture on the window: before any handler of the editor. An on-screen keyboard may send
  // `beforeinput` alone, without a useful `keydown`.
  window.addEventListener('keydown', press, true);
  window.addEventListener('beforeinput', press, true);
  window.addEventListener('keyup', forget, true);
  element.addEventListener('input', input);

  const supported = PerformanceObserver.supportedEntryTypes.includes('event');
  const keep = (list: PerformanceEntryList): void => {
    for (const entry of list as PerformanceEventTiming[]) {
      const { name, duration } = entry;
      entries.push({ name, duration, interactionId: entry.interactionId });
    }
  };
  const observer = supported
    ? new PerformanceObserver((list) => {
        keep(list.getEntries());
      })
    : undefined;
  // Event Timing's own option, which TypeScript's DOM types do not list yet.
  const options: PerformanceObserverInit & { durationThreshold: number } = {
    type: 'event',
    durationThreshold: THRESHOLD_MS,
  };
  observer?.observe(options);

  return {
    stop: async () => {
      await pending;
      // An entry is ready once the frame after its event has been presented.
      for (let frame = 0; frame < 3; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (observer !== undefined) keep(observer.takeRecords());
      observer?.disconnect();
      window.removeEventListener('keydown', press, true);
      window.removeEventListener('beforeinput', press, true);
      window.removeEventListener('keyup', forget, true);
      element.removeEventListener('input', input);
      const keystrokes = handled.length;
      return {
        keystrokes,
        handled: keystrokes === 0 ? null : summarize(handled),
        painted: painted.length === 0 ? null : summarize(painted),
        eventTiming: supported ? summarizeEvents(entries, keystrokes) : null,
      };
    },
  };
}
