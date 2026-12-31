// `test` and `expect` for every spec in e2e/ — Playwright's, with the console guard on the
// `context` fixture and the network guard on every browser, request context and test, and on the
// spec's own Node code, so that every test has them without asking. A lint rule keeps specs from
// importing @playwright/test's own `test` and losing the guards (docs/tech/quality.md#end-to-end-tests).
import { test as base, expect } from '@playwright/test';
import {
  guardNodeNetwork,
  LOOPBACK_BYPASS,
  type NetworkTrap,
  networkReport,
  startNetworkTrap,
} from '@scholion/test-utils/network';
import { type ConsoleException, watchConsole } from './console-guard.ts';
import { repeatLostNavigation } from './lost-navigation.ts';

// A spec's own Node code (a plain fetch, an npm client) bypasses the browser's proxy; this guard
// stops it in the process itself, from the moment a spec imports this file.
const nodeGuard = guardNodeNetwork();

/** Requests of tests marked to fail (`test.fail()`), which would count the guard's error as theirs. */
const inFailingTests: string[] = [];

interface WorkerFixtures {
  networkTrap: NetworkTrap;
}

interface TestFixtures {
  networkGuard: undefined;
  /**
   * Console messages a spec expects, each with the record of its known bug; never for the app,
   * whose definition of done allows no console error or warning. Set with `test.use`.
   */
  consoleExceptions: readonly ConsoleException[];
  /**
   * Whether the app may register its service worker. Only the tests of offline use do
   * (support/offline.ts): it would answer before `page.route` sees a request, and load every file of
   * the app for each test.
   */
  serviceWorker: boolean;
  /**
   * Opens the test's window in a new profile, which goes with the test. Playwright's own windows are
   * private, and WebKit, like Safari, gives a private window no private file system.
   */
  normalWindow: boolean;
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  consoleExceptions: [[], { option: true }],
  serviceWorker: [false, { option: true }],
  normalWindow: [false, { option: true }],

  networkTrap: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads a fixture's dependencies from this pattern; the trap has none
    async ({}, use) => {
      const trap = await startNetworkTrap();
      await use(trap);
      // A beacon sent while a page closed, or Node code in beforeAll, afterAll or at import.
      const outside = [...(await trap.close()), ...nodeGuard.takeOutsideTests()];
      const late = [
        ...networkReport(outside, 'outside any test'),
        ...networkReport(inFailingTests.splice(0), 'in tests marked to fail'),
      ];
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
    async ({ networkTrap }, use, testInfo) => {
      networkTrap.beginTest();
      nodeGuard.beginTest();
      await use(undefined);
      const requests = [...networkTrap.endTest(), ...nodeGuard.endTest()];
      if (testInfo.expectedStatus === 'failed') {
        inFailingTests.push(...requests);
        return;
      }
      const report = networkReport(requests, 'during this test');
      if (report.length > 0) throw new Error(report.join('\n'));
    },
    { auto: true },
  ],

  context: async (
    {
      context: privateWindow,
      normalWindow,
      playwright,
      browserName,
      consoleExceptions,
      serviceWorker,
    },
    use,
    testInfo,
  ) => {
    // Playwright gives it the options of the project, the proxy of the network guard included.
    const context = normalWindow
      ? await playwright[browserName].launchPersistentContext('')
      : privateWindow;
    const guard = watchConsole(context, consoleExceptions);
    if (browserName === 'webkit') {
      context.on('page', (page) => {
        repeatLostNavigation(page, () => {
          testInfo.annotations.push({ type: 'WebKit lost a navigation', description: page.url() });
        });
      });
    }
    if (!serviceWorker) {
      // Playwright's own `serviceWorkers: 'block'` logs a warning, which the guard would count.
      await context.addInitScript(() => {
        // No such thing on a page over plain HTTP elsewhere.
        if (!('ServiceWorkerContainer' in globalThis)) return;
        ServiceWorkerContainer.prototype.register = () => new Promise(() => undefined);
      });
    }
    await use(context);
    if (normalWindow) await context.close();
    const report = guard.report();
    if (report.length > 0) throw new Error(report.join('\n'));
  },
});

export { expect };
