// The browser commands of the network guard in Vitest browser mode (docs/tech/quality.md#no-live-network):
// the browser setup file calls them (vitest/network-browser-setup.ts, which adds them to Vitest's
// `BrowserCommands`), and they run in Vitest's Node process (browser-guard.ts).

/** What the setup file in the browser asks the trap of its engine. */
export interface NetworkGuardCommands {
  /** Starts a test; what arrived since the previous test ended belongs to no test. */
  readonly networkGuardBeginTest: () => Promise<void>;
  /** Ends a test and returns what the trap stopped during it. */
  readonly networkGuardEndTest: () => Promise<string[]>;
  /** Returns what the trap stopped outside any test, and anything still unclaimed. */
  readonly networkGuardTakeOutsideTests: () => Promise<string[]>;
}
