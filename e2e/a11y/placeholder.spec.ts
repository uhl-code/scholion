import { chooseLanguage, expectLanguage } from '../support/language.ts';
import { expectNoAxeViolations } from '../support/axe.ts';
import { expect, test } from '../support/test.ts';

// Light, dark and high contrast, each from left to right and from right to left
// (docs/ux/accessibility.md, "Testing").
for (const [theme, media] of [
  ['light', { colorScheme: 'light' }],
  ['dark', { colorScheme: 'dark' }],
  ['high contrast', { colorScheme: 'light', contrast: 'more' }],
  ['high contrast, dark', { colorScheme: 'dark', contrast: 'more' }],
] as const) {
  test(`A11Y-01 axe finds no violations on the placeholder page: ${theme}`, async ({ page }) => {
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
  });
}
