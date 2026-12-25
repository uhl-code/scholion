// Opening the addresses inside the app (docs/tech/platforms-release.md#web-app-pwa).
import { expect, type Page } from '@playwright/test';

/** The address of a project that this browser does not have, somewhere inside the project. */
export const PROJECT_ADDRESS = '/project/p-7k3m9q2x/sketch';
export const UNKNOWN_ADDRESS = '/no/such/page';

/** Opens an address that the host answers with 404 and the app's own page. */
export async function openUnknownAddress(page: Page): Promise<void> {
  // Chromium logs an error for every page that comes with status 404, whatever the page does, and
  // the console guard would fail the test: it gets the same answer with another status.
  let status: number | undefined;
  if (page.context().browser()?.browserType().name() === 'chromium') {
    await page.route(UNKNOWN_ADDRESS, async (route) => {
      const response = await route.fetch();
      status = response.status();
      await route.fulfill({ response, status: 200 });
    });
  }
  const response = await page.goto(UNKNOWN_ADDRESS);
  expect(status ?? response?.status()).toBe(404);
}
