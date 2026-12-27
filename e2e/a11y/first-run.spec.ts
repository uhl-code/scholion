import { breakLanguages, chooseLanguage, expectLanguage } from '../support/language.ts';
import { expectNoAxeViolations } from '../support/axe.ts';
import { expect, test } from '../support/test.ts';
import { THEME_MEDIA } from '../support/themes.ts';

// Light, dark, high contrast and the colours of the system, each from left to right and from right to left
// (docs/ux/accessibility.md, "Testing").
for (const [theme, media] of THEME_MEDIA) {
  test(`A11Y-01 axe finds no violations on the first page: ${theme}`, async ({ page }) => {
    await page.emulateMedia(media);
    await page.goto('/');
    await expectLanguage(page, 'en', 'ltr');

    for (const direction of ['ltr', 'rtl'] as const) {
      if (direction === 'rtl') {
        await chooseLanguage(page, 'Test: right to left');
        await expectLanguage(page, 'ar-XB', direction);
      }
      await expectNoAxeViolations(page);

      await page.getByRole('banner').getByRole('button').click();
      await expect(page.getByRole('option', { name: 'Deutsch' })).toBeVisible();
      await expectNoAxeViolations(page);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('listbox')).toBeHidden();
    }

    await breakLanguages(page);
    await page.getByRole('banner').getByRole('button').click();
    await page.getByRole('option', { name: 'Deutsch' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expectNoAxeViolations(page);
  });
}
