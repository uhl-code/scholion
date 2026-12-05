// The deployment test (docs/tech/quality.md#deployment-tests): checks a deployed site — a preview
// or the beta, named by SCHOLION_DEPLOYMENT_URL — against the build it was deployed from, which
// must lie in apps/web/dist (in CI the artifact that was uploaded). `pnpm e2e:deployment` runs it
// after a deployment, never `pnpm e2e` or `pnpm verify`: unlike every other test it reaches the
// network, but only that one origin (./test.ts).
import { defineConfig } from '@playwright/test';
import { DEPLOYMENT_VARIABLE, deploymentOrigin, LOCAL_ORIGIN, LOCAL_PORT } from './target.ts';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  outputDir: '../test-results/deployment',
  forbidOnly: true,
  fullyParallel: true,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: deploymentOrigin(process.env[DEPLOYMENT_VARIABLE]),
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [
    // Requests from Node: no browser starts.
    { name: 'headers', testMatch: 'headers.spec.ts' },
    // WebKit is left out: Playwright's build does not use the TLS stack of Safari. The browsers
    // read one plain-text page and run no script at all (./test.ts).
    {
      name: 'chromium',
      testMatch: 'key-exchange.spec.ts',
      use: { browserName: 'chromium', javaScriptEnabled: false },
    },
    {
      name: 'firefox',
      testMatch: 'key-exchange.spec.ts',
      use: { browserName: 'firefox', javaScriptEnabled: false },
    },
  ],
  webServer: {
    // The model: the same build with the headers of its _headers, as the end-to-end tests see it.
    // `vite preview` refuses to start without a build. Bound to loopback only.
    command: `pnpm --dir ../../apps/web exec vite preview --host 127.0.0.1 --port ${String(LOCAL_PORT)} --strictPort`,
    url: LOCAL_ORIGIN,
    reuseExistingServer: false,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
