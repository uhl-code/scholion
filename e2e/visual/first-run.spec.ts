import { expectLanguage, rememberLanguage } from '../support/language.ts';
import { expectScreen } from '../support/visual.ts';
import { expect, test } from '../support/test.ts';
import { pretendUpdate } from '../support/update-notice.ts';

for (const colorScheme of ['light', 'dark'] as const) {
  test(`M00-05a the first page matches its screen in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await expectLanguage(page, 'en', 'ltr');

    await expectScreen(page, `first-run-${colorScheme}`);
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
  test(`I18N-01 I18N-05 the first page matches its screen in ${locale}`, async ({ page }) => {
    await rememberLanguage(page, locale);
    await page.goto('/');
    await expectLanguage(page, locale, direction);

    await expectScreen(page, `first-run-${locale.toLowerCase()}`);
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

test('A11Y-01 the first page and its open list match their screens with text at twice its size', async ({
  page,
  viewport,
}) => {
  if (viewport === null || viewport.width >= 600) return;
  await page.goto('/');
  await expectLanguage(page, 'en', 'ltr');
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await expectScreen(page, 'first-run-large-text');

  await page.getByRole('banner').getByRole('button').click();
  await expect(page.getByRole('option', { name: 'Deutsch' })).toBeVisible();
  await expectScreen(page, 'languages-large-text');
});

for (const [locale, colorScheme] of [
  ['en', 'light'],
  ['de', 'dark'],
  ['ar-XB', 'light'],
] as const) {
  test(`PLT-05 the bar matches its screen while a newer version waits, ${locale}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await rememberLanguage(page, locale);
    const arrive = await pretendUpdate(page);
    await page.goto('/');
    const bar = page.getByRole('banner');
    await expect(bar.getByRole('button')).toBeVisible();
    await arrive();
    await expect(bar.getByRole('button')).toHaveCount(2);

    await expectScreen(page, `update-${locale.toLowerCase()}`, { part: bar });
  });
}
