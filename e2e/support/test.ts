// `test` and `expect` for every spec in e2e/ — Playwright's, with the console guard on the
// `context` fixture and the network guard on every browser, request context and test, so that
// every test has them without asking. A lint rule keeps specs from importing @playwright/test's
// own `test` and losing the guards (docs/tech/quality.md#end-to-end-tests).
import { test as base, expect } from '@playwright/test';
import { watchConsole } from './console-guard.ts';
import {
  LOOPBACK_BYPASS,
  type NetworkTrap,
  networkReport,
  startNetworkTrap,
} from './network-trap.ts';

interface WorkerFixtures {
  networkTrap: NetworkTrap;
}

interface TestFixtures {
  networkGuard: undefined;
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  networkTrap: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads a fixture's dependencies from this pattern; the trap has none
    async ({}, use) => {
      const trap = await startNetworkTrap();
      await use(trap);
      const late = networkReport(await trap.close(), 'after their test had ended');
      if (late.length > 0) throw new Error(late.join('\n'));
    },
    { scope: 'worker' },
  ],

  launchOptions: [
    async ({ launchOptions, networkTrap }, use) => {
      await use({
        ...launchOptions,
        proxy: { server: networkTrap.server, bypass: LOOPBACK_BYPASS },
      });
    },
    { scope: 'worker' },
  ],

  // Playwright's own request context, for API calls from the test, runs in Node outside the browser.
  request: async ({ playwright, baseURL, networkTrap }, use) => {
    const request = await playwright.request.newContext({
      ...(baseURL === undefined ? {} : { baseURL }),
      proxy: { server: networkTrap.server, bypass: LOOPBACK_BYPASS },
    });
    await use(request);
    await request.dispose();
  },

  networkGuard: [
    async ({ networkTrap }, use) => {
      networkTrap.beginTest();
      await use(undefined);
      const report = networkReport(networkTrap.endTest(), 'during this test');
      if (report.length > 0) throw new Error(report.join('\n'));
    },
    { auto: true },
  ],

  context: async ({ context }, use) => {
    const guard = watchConsole(context);
    await use(context);
    const report = guard.report();
    if (report.length > 0) throw new Error(report.join('\n'));
  },
});

export { expect };
