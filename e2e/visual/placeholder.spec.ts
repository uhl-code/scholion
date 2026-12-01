import { expectScreen } from '../support/visual.ts';
import { expect, test } from '../support/test.ts';

for (const colorScheme of ['light', 'dark'] as const) {
  test(`M00-13b the placeholder page matches its screen in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await expectScreen(page, `placeholder-${colorScheme}`);
  });
}
