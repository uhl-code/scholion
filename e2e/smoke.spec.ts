import { APP_NAME } from '@scholion/core';
import { expect, test } from './support/test.ts';

test('M00-13a the placeholder page opens and names the app', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle(APP_NAME);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(
    page.getByRole('main').getByRole('heading', { level: 1, name: APP_NAME }),
  ).toBeVisible();
});
