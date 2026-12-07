// How long the main thread was blocked while something loaded: a chain of tasks, each scheduling
// the next, records the longest gap between two of them. An input event waits at most that long,
// so it answers "does loading block the first input?" in every engine (Long Tasks are Chromium's).

/** Runs `callback` in a task of its own as soon as the event loop is free. */
export type Scheduler = (callback: () => void) => void;

export interface BlockingReport {
  /** Longest time between two ticks: the longest the page could not react to input. */
  readonly longestBlockMs: number;
  readonly ticks: number;
}

export interface BlockingProbe {
  readonly stop: () => BlockingReport;
}

export function probeMainThread(now: () => number, schedule: Scheduler): BlockingProbe {
  let last = now();
  let longest = 0;
  let ticks = 0;
  let running = true;
  const tick = (): void => {
    if (!running) return;
    const time = now();
    longest = Math.max(longest, time - last);
    last = time;
    ticks++;
    schedule(tick);
  };
  schedule(tick);
  return {
    stop: () => {
      running = false;
      longest = Math.max(longest, now() - last);
      return { longestBlockMs: Math.round(longest * 1000) / 1000, ticks };
    },
  };
}

/**
 * A scheduler on a MessageChannel: unlike `setTimeout(0)`, which browsers clamp to 4 ms once
 * calls nest, a message is delivered in the next task.
 */
export function messageScheduler(): Scheduler {
  const channel = new MessageChannel();
  const waiting: (() => void)[] = [];
  channel.port1.onmessage = () => {
    waiting.shift()?.();
  };
  return (callback) => {
    waiting.push(callback);
    channel.port2.postMessage(null);
  };
}
