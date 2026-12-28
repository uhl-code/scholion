import { breakLanguages, chooseLanguage, expectLanguage } from '../support/language.ts';
import { expectNoAxeViolations } from '../support/axe.ts';
import { expectShown } from '../support/shown.ts';
import { expect, test } from '../support/test.ts';
import { showTheme, THEMES } from '../support/themes.ts';

// Every theme from left to right and from right to left (docs/ux/accessibility.md, "Testing").
for (const [name, theme] of THEMES) {
  test(`A11Y-01 axe finds no violations on the first page: ${name}`, async ({ page }) => {
    await page.goto('/');
    await expectLanguage(page, 'en', 'ltr');
    await showTheme(page, theme);

    for (const direction of ['ltr', 'rtl'] as const) {
      if (direction === 'rtl') {
        await chooseLanguage(page, 'Test: right to left');
        await expectLanguage(page, 'ar-XB', direction);
      }
      await expectNoAxeViolations(page);

      await page.getByRole('banner').getByRole('button').click();
      await expect(page.getByRole('option', { name: 'Deutsch' })).toBeVisible();
      // Before that, its texts have the contrast of the moment.
      await expectShown(page.getByRole('dialog'));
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
