import { APP_NAME } from '@scholion/core';
import { expect, test } from './support/test.ts';

test('M00-13a the first page opens, names the app and asks its question', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle(APP_NAME);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('banner').getByText(APP_NAME, { exact: true })).toBeVisible();
  await expect(
    page
      .getByRole('main')
      .getByRole('heading', { level: 1, name: 'What question should this work answer?' }),
  ).toBeVisible();
});

test('M00-15d the page names its icon, and the server has it', async ({ page }) => {
  await page.goto('/');

  // Without one, Chromium asks for /favicon.ico, whose 404 Lighthouse counts as a console error.
  const href = await page.locator('link[rel="icon"]').getAttribute('href');
  expect(href).toBe('/favicon.svg');
  const icon = await page.request.get(href ?? '');
  expect(icon.status()).toBe(200);
  expect(icon.headers()['content-type']).toMatch(/^image\/svg\+xml/);
});
