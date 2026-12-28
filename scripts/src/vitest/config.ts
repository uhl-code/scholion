// The one Vitest configuration of the repository (docs/tech/quality.md#test-levels). Every package
// runs it from its own folder — `vitest run --config ../../scripts/src/vitest/config.ts --project …`
// — so that Vitest's root is the package, and no package needs a configuration file of its own
// (which would need Node types next to code such as packages/core that must not see them).
import { fileURLToPath } from 'node:url';
import { lingui } from '@lingui/vite-plugin';
import { enginesHere } from '@scholion/test-utils/engines';
import {
  failRunOnLateRequests,
  guardNodeNetwork,
  startBrowserNetworkGuard,
} from '@scholion/test-utils/network';
import type { FastCheckSettings } from '@scholion/test-utils/vitest-settings';
import tailwindcss from '@tailwindcss/vite';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { browserProfiles } from './profiles.ts';
import { filesOf, type ProjectName } from './projects.ts';
import { fastCheckSettings, fixtureRun, propertyTimeout } from './settings.ts';

// A path, not an import: Vitest loads setup files inside the test run, from the package they
// belong to, so their imports (fast-check, Testing Library) resolve from packages/test-utils.
const setupFile = (name: string): string =>
  fileURLToPath(new URL(`../../../packages/test-utils/src/vitest/${name}`, import.meta.url));

const fastCheck: FastCheckSettings = fastCheckSettings(process.env);
// SCHOLION_VITEST_FIXTURES=1 runs the fixture files of the guards' self-tests instead of the tests.
const kind = fixtureRun(process.env) ? 'fixtures' : 'tests';
const files = (project: ProjectName): { include: string[]; exclude: string[] } =>
  filesOf(project, kind);

// Registered first, so that its after-hooks run last (docs/tech/quality.md#no-live-network).
const networkGuard = setupFile('network-setup.ts');
const fixtureSetup = fileURLToPath(
  new URL(
    '../../../packages/test-utils/src/network/fixtures/main-process-setup.ts',
    import.meta.url,
  ),
);

// Vitest's own process loads this file first: from here on its connections outside loopback —
// of plugins, globalSetup files and browser commands — are stopped too.
const mainGuard = guardNodeNetwork();

// A trap proxy for each engine of the browser project, started here because each instance's
// launch options name its trap and Vitest launches browsers early, before any setup file or
// plugin hook runs. Traps never keep a process alive, so runs without browser tests end as usual.
const { engines } = enginesHere();
const browserGuard = await startBrowserNetworkGuard(engines);

// A fresh persistent profile per engine and run, so that WebKit offers the origin private file
// system; removed when Vitest ends.
const profiles = browserProfiles(engines, process.cwd());
process.once('exit', profiles.remove);

// As in apps/web/config/messages.ts: no code from the shared /tmp/jiti.
process.env['JITI_FS_CACHE'] ??= 'false';

export default defineConfig({
  plugins: [
    // What no test could report fails the run, once Vitest has closed the browser pages.
    failRunOnLateRequests([
      { when: "in Vitest's main process", take: mainGuard.takeOutsideTests },
      { when: 'after the last test of a browser', take: browserGuard.close },
    ]),
    // Message macros and catalogs, as in the build (apps/web/config/messages.ts).
    lingui({
      configPath: fileURLToPath(
        new URL('../../../packages/i18n/lingui.config.ts', import.meta.url),
      ),
      macroTransform: true,
    }),
    // The classes of components, for the browser tests that measure them (apps/web/src/index.css).
    tailwindcss(),
  ],
  test: {
    // After-hooks run in reverse order of registration (Vitest's default, pinned): the network
    // guard's, registered first by its setup file, run last.
    sequence: { hooks: 'stack' },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          ...files('unit'),
          setupFiles: [networkGuard],
          // The self-test also proves that a request from Vitest's own process fails the run.
          ...(kind === 'fixtures' ? { globalSetup: [fixtureSetup] } : {}),
        },
      },
      {
        extends: true,
        test: {
          name: 'prop',
          environment: 'node',
          ...files('prop'),
          setupFiles: [networkGuard, setupFile('property-setup.ts')],
          provide: { fastCheck },
          testTimeout: propertyTimeout(fastCheck),
        },
      },
      {
        extends: true,
        test: {
          name: 'component',
          environment: 'happy-dom',
          ...files('component'),
          setupFiles: [networkGuard, setupFile('component-setup.ts')],
        },
      },
      {
        extends: true,
        resolve: {
          // Loro only through its web build (spikes/crdt/src/loro.ts), also where a library such
          // as loro-prosemirror imports the bare package, so that both share one Loro (M00-11).
          // M00-16 removes it with the spikes unless M01 binds the editor the same way (ADR-0004).
          alias: [{ find: /^loro-crdt$/, replacement: 'loro-crdt/web' }],
        },
        test: {
          name: 'browser',
          ...files('browser'),
          setupFiles: [setupFile('network-browser-setup.ts')],
          // Runs only when this project does, so a missing engine is said once per run.
          globalSetup: [fileURLToPath(new URL('./engine-notice.ts', import.meta.url))],
          browser: {
            enabled: true,
            // Vitest opens visible windows outside CI unless told otherwise.
            headless: true,
            screenshotFailures: false,
            commands: browserGuard.commands,
            // Each engine behind its own trap, its test files one after another, so that the trap
            // knows which test a request belongs to. One after another is also what lets Vitest
            // use the persistent profile: all files of an engine share its one context, so tests
            // remove what they store.
            instances: engines.map((browser) => ({
              browser,
              fileParallelism: false,
              provider: playwright({
                launchOptions: { proxy: browserGuard.proxyFor(browser) },
                persistentContext: profiles.folderOf(browser),
              }),
            })),
          },
        },
      },
    ],
  },
});
