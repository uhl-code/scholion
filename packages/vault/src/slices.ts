// Long work on the main thread, in slices that leave the browser time for the author
// (AGENTS.md, "Code conventions").

/** Of the 8 ms that nothing may hold up the page for: one more file usually fits behind them. */
const SLICE_MS = 6;

/**
 * For work that goes step by step and calls this between two of them: lets the browser have its turn
 * once a slice is over. `now` is a clock in milliseconds.
 */
export function inSlices(
  now: () => number,
  giveWay: () => Promise<void>,
): () => Promise<void> | undefined {
  let start = now();
  return () => {
    if (now() - start < SLICE_MS) return undefined;
    return giveWay().then(() => {
      start = now();
    });
  };
}
