// End-to-end tests (docs/tech/quality.md#end-to-end-tests). `pnpm e2e` builds the web app and runs
// them against its production build; `pnpm e2e --project chromium-phone` picks one project.
import { defineConfig } from '@playwright/test';
import { enginesHere } from '@scholion/test-utils/engines';
import { guardNodeNetwork } from '@scholion/test-utils/network';
import { BROWSER_SERVER, refuseConnectOverrides } from './support/browser-server.ts';
import { LAB_ORIGIN, LAB_PORT } from './support/lab.ts';
import { projects } from './support/projects.ts';

// The runner and every worker load this file first, so Node code of the run is guarded from here
// on, before any spec or helper is imported; support/test.ts reports what a worker stopped.
guardNodeNetwork();
// Playwright's own variables could point every project at another browser server and around the
// trap proxy; the run stops instead (ADR-0015).
refuseConnectOverrides();

/** A port of its own, so that a running `vite preview` (4173) or dev server is never tested. */
const PORT = 4390;
const ORIGIN = `http://127.0.0.1:${String(PORT)}`;

export default defineConfig({
  testDir: '.',
  // Vitest takes *.test.ts (the helpers' own tests), Playwright *.spec.ts.
  testMatch: '**/*.spec.ts',
  forbidOnly: true,
  fullyParallel: true,
  retries: 0,
  reporter: 'list',
  globalSetup: './support/engine-notice.ts',
  // Baselines come from Playwright's container only (ADR-0015), so they carry no platform suffix.
  snapshotPathTemplate:
    '{testDir}/{testFileDir}/__screenshots__/{testFileName}/{projectName}/{arg}{ext}',
  expect: {
    // CSS pixels, no running animations, no blinking caret: one image per state, whatever the
    // device. Playwright's default per-pixel threshold stays; no pixel may differ beyond it.
    toHaveScreenshot: { scale: 'css', animations: 'disabled', caret: 'hide' },
  },
  use: {
    baseURL: ORIGIN,
    locale: 'en-US',
    timezoneId: 'UTC',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: projects(enginesHere().engines, BROWSER_SERVER),
  webServer: [
    {
      // The production build, as users get it; `pnpm e2e` builds it first. Bound to loopback only.
      command: `pnpm --dir ../apps/web exec vite preview --host 127.0.0.1 --port ${String(PORT)} --strictPort`,
      url: ORIGIN,
      reuseExistingServer: false,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      // The spike lab's build, with the headers of its deployment from its own vite.config.ts
      // (support/lab.ts names the port); M00-16 removes it.
      command: `pnpm --dir ../spikes/lab exec vite preview --host 127.0.0.1 --port ${String(LAB_PORT)} --strictPort`,
      url: LAB_ORIGIN,
      reuseExistingServer: false,
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
});
