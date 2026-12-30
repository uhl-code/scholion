import type { Locator } from '@playwright/test';
import { breakLanguages, chooseLanguage, expectLanguage } from '../support/language.ts';
import { expectNoAxeViolations } from '../support/axe.ts';
import { expectShown } from '../support/shown.ts';
import { expect, test } from '../support/test.ts';
import { showTheme, THEMES } from '../support/themes.ts';
import { pretendUpdate, updateNotice } from '../support/update-notice.ts';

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

test('PLT-05 A11Y-01 axe finds no violations while an update waits, and the keyboard reaches it', async ({
  page,
}) => {
  const arrive = await pretendUpdate(page);
  await page.goto('/');
  const language = page.getByRole('banner').getByRole('button', { name: 'Language' });
  await language.focus();
  await arrive();
  const notice = updateNotice(page);
  await expect(notice).toBeVisible();
  // Whoever is in the middle of something stays there.
  await expect(language).toBeFocused();
  for (const [, theme] of THEMES) {
    await showTheme(page, theme);
    await expectNoAxeViolations(page);
  }
  await page.keyboard.press('Shift+Tab');
  await expect(notice).toBeFocused();
});

test('PLT-05 A11Y-01 an update is read out also while a list is open', async ({ page }) => {
  const arrive = await pretendUpdate(page);
  await page.goto('/');
  await page.getByRole('banner').getByRole('button').click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await arrive();
  const said = page.getByRole('status').filter({ hasText: 'An update of the app is ready.' });
  await expect(said).toBeAttached();
  // React Aria silences the page behind a list, which Playwright's roles do not see.
  const isSilent = (place: Locator) =>
    place.evaluate((element) => element.closest('[inert], [aria-hidden="true"]') !== null);
  expect(await isSilent(said)).toBe(false);
  expect(await isSilent(updateNotice(page))).toBe(true);
});
