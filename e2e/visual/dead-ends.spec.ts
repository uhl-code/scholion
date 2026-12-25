import { openUnknownAddress, PROJECT_ADDRESS } from '../support/addresses.ts';
import { expectLanguage, rememberLanguage } from '../support/language.ts';
import { expectScreen } from '../support/visual.ts';
import { test } from '../support/test.ts';

for (const colorScheme of ['light', 'dark'] as const) {
  test(`M00-05d the address of a missing project matches its screen in ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(PROJECT_ADDRESS);
    await expectLanguage(page, 'en', 'ltr');

    await expectScreen(page, `missing-project-${colorScheme}`);
  });
}

for (const [locale, direction] of [
  ['en-XA', 'ltr'],
  ['ar-XB', 'rtl'],
] as const) {
  test(`I18N-05 the address of a missing project matches its screen in ${locale}`, async ({
    page,
  }) => {
    await rememberLanguage(page, locale);
    await page.goto(PROJECT_ADDRESS);
    await expectLanguage(page, locale, direction);

    await expectScreen(page, `missing-project-${locale.toLowerCase()}`);
  });
}

test('I18N-01 an unknown address matches its screen in de', async ({ page }) => {
  await rememberLanguage(page, 'de');
  await openUnknownAddress(page);
  await expectLanguage(page, 'de', 'ltr');

  await expectScreen(page, 'unknown-address-de');
});

// axe does not see that a browser draws a plate behind text in forced colours, nor the state of a
// control: the text of the button once had the colour of its plate.
test('A11Y-01 the button of an empty state can be read in forced colours', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', forcedColors: 'active' });
  await page.goto(PROJECT_ADDRESS);
  await expectLanguage(page, 'en', 'ltr');
  await page.getByRole('main').getByRole('link').hover();

  await expectScreen(page, 'missing-project-forced-colors');
});
