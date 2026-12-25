// `test` and `expect` for the deployment test (docs/tech/quality.md#deployment-tests): Playwright's
// own, without the guards of e2e/support/test.ts, which refuse every request outside loopback,
// because this test exists to reach one deployment. Instead, every request goes to that origin or
// to the local model on loopback: the spec's Node requests through the two request contexts here,
// and the browsers only to Cloudflare's trace page, with JavaScript off — everything else they ask
// for is aborted, so no page of the deployment, which may be a pull request's code, ever runs in a
// test browser (in CI the preview's check runs in the default branch's context,
// docs/tech/platforms-release.md). A lint rule lets only this file and e2e/support/test.ts import
// Playwright's own `test`.
import { existsSync, readFileSync } from 'node:fs';
import { type APIRequestContext, test as base, expect } from '@playwright/test';
import {
  appAddresses,
  DEPLOYMENT_VARIABLE,
  deploymentOrigin,
  firstScript,
  LOCAL_ORIGIN,
  TRACE_PATH,
} from './target.ts';

/** The build both servers must serve. */
export interface Build {
  readonly page: string;
  /** The first hashed script the page loads. */
  readonly script: string;
  /** Addresses inside the app, which must answer with the page. */
  readonly addresses: readonly string[];
}

/** No server hands out this file, so the test reads it from the build. */
const REDIRECTS = new URL('../../apps/web/dist/_redirects', import.meta.url);

interface WorkerFixtures {
  origin: string;
  build: Build;
}

interface TestFixtures {
  /** Requests to the deployment; redirects are not followed, so each answer is seen as sent. */
  deployed: APIRequestContext;
  /** Requests to `vite preview` with the same build: the model of the deployment. */
  local: APIRequestContext;
}

/** How long a deployment may take to reach Cloudflare's edge after wrangler returned. */
const ARRIVAL = 120_000;

export const test = base.extend<TestFixtures, WorkerFixtures>({
  origin: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads a fixture's dependencies from this pattern; the origin has none
    async ({}, use) => {
      await use(deploymentOrigin(process.env[DEPLOYMENT_VARIABLE]));
    },
    { scope: 'worker' },
  ],

  build: [
    async ({ playwright, origin }, use) => {
      const local = await playwright.request.newContext({ baseURL: LOCAL_ORIGIN, maxRedirects: 0 });
      const deployed = await playwright.request.newContext({ baseURL: origin, maxRedirects: 0 });
      const page = await (await local.get('/')).text();
      const script = firstScript(page);
      if (script === undefined) throw new Error('The local build loads no hashed script.');
      // wrangler returns before every edge has the new version; a page that never arrives means
      // the deployment is not this build.
      await expect
        .poll(async () => (await deployed.get('/', { maxRedirects: 0 })).text(), {
          message: `${origin} serves the build in apps/web/dist`,
          timeout: ARRIVAL,
          intervals: [5_000],
        })
        .toBe(page);
      await Promise.all([local.dispose(), deployed.dispose()]);
      const redirects = existsSync(REDIRECTS) ? readFileSync(REDIRECTS, 'utf8') : '';
      await use({ page, script, addresses: appAddresses(redirects) });
    },
    { scope: 'worker', timeout: ARRIVAL + 30_000 },
  ],

  deployed: async ({ playwright, origin }, use) => {
    const context = await playwright.request.newContext({ baseURL: origin, maxRedirects: 0 });
    await use(context);
    await context.dispose();
  },

  local: async ({ playwright }, use) => {
    const context = await playwright.request.newContext({ baseURL: LOCAL_ORIGIN, maxRedirects: 0 });
    await use(context);
    await context.dispose();
  },

  context: async ({ context, origin }, use) => {
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      await (url.origin === origin && url.pathname === TRACE_PATH
        ? route.continue()
        : route.abort('blockedbyclient'));
    });
    await use(context);
  },
});

export { expect };
