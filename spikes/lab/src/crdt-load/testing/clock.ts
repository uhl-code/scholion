/**
 * A clock for tests that check that something was timed: `performance.now()`, but no two readings
 * are the same. The page's own clock moves in steps of 1 ms in Firefox and WebKit, and what takes
 * less, as everything does on a small project, would read as 0 ms, like a time never taken.
 */
export function movingClock(): () => number {
  let last = -Infinity;
  return () => {
    last = Math.max(performance.now(), last + 0.001);
    return last;
  };
}
