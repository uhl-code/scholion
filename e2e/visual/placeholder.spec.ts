import { expectLanguage, rememberLanguage } from '../support/language.ts';
import { expectScreen } from '../support/visual.ts';
import { expect, test } from '../support/test.ts';

for (const colorScheme of ['light', 'dark'] as const) {
  test(`M00-13b the placeholder page matches its screen in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await expectLanguage(page, 'en', 'ltr');

    await expectScreen(page, `placeholder-${colorScheme}`);
  });

  test(`M00-08a the list of languages matches its screen in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await page.getByRole('banner').getByRole('button').click();
    await expect(page.getByRole('option', { name: 'Deutsch' })).toBeVisible();

    await expectScreen(page, `languages-${colorScheme}`);
  });
}

// The language comes from an earlier visit, so that neither pointer nor focus shows on the screen.
for (const [locale, direction] of [
  ['de', 'ltr'],
  ['en-XA', 'ltr'],
  ['ar-XB', 'rtl'],
] as const) {
  test(`I18N-01 I18N-05 the placeholder page matches its screen in ${locale}`, async ({ page }) => {
    await rememberLanguage(page, locale);
    await page.goto('/');
    await expectLanguage(page, locale, direction);

    await expectScreen(page, `placeholder-${locale.toLowerCase()}`);
  });
}

test('I18N-05 the list of languages matches its screen in ar-XB', async ({ page }) => {
  await rememberLanguage(page, 'ar-XB');
  await page.goto('/');
  await expectLanguage(page, 'ar-XB', 'rtl');
  await page.getByRole('banner').getByRole('button').click();
  await expect(page.getByRole('option', { name: 'Deutsch' })).toBeVisible();

  await expectScreen(page, 'languages-ar-xb');
});
