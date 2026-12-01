// Setup file of the `browser` project: the network guard of Vitest browser mode
// (docs/tech/quality.md#no-live-network). The browser sends everything but loopback to the trap of
// its engine, which refuses it; these commands ask the trap, in Vitest's Node process, what it
// stopped, and the test that made the request fails afterwards (network-reporting.ts).
import { commands } from 'vitest/browser';
import type { NetworkGuardCommands } from '../network/browser-commands.ts';
import { failTestsOnStoppedRequests } from './network-reporting.ts';

// Declared here, where the commands are called, so that only this package's browser code sees them.
declare module 'vitest/browser' {
  interface BrowserCommands {
    networkGuardBeginTest: NetworkGuardCommands['networkGuardBeginTest'];
    networkGuardEndTest: NetworkGuardCommands['networkGuardEndTest'];
    networkGuardTakeOutsideTests: NetworkGuardCommands['networkGuardTakeOutsideTests'];
  }
}

failTestsOnStoppedRequests({
  beginTest: () => commands.networkGuardBeginTest(),
  endTest: () => commands.networkGuardEndTest(),
  takeOutsideTests: () => commands.networkGuardTakeOutsideTests(),
});
