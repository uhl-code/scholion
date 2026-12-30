// `test` for the specs of offline use and updates: the app with its service worker, at a site of its
// own for each test (site.ts).
import type { Page } from '@playwright/test';
import { type Site, startSite } from './site.ts';
import { expect, test as base } from './test.ts';

export { expect };

export const test = base.extend<{ site: Site }>({
  serviceWorker: true,
  site: async ({ baseURL, browserName }, use) => {
    if (baseURL === undefined) throw new Error('the address of the build is missing');
    const site = await startSite(baseURL, browserName);
    await use(site);
    await site.stop();
  },
});

/** Opens the app and waits until the browser keeps every file of it. */
export async function visit(page: Page, site: Site, path = '/'): Promise<void> {
  await page.goto(site.origin + path);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller !== null) return;
    await new Promise((resolve) => {
      navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
    });
  });
}
