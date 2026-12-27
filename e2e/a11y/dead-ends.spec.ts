import { openUnknownAddress, PROJECT_ADDRESS } from '../support/addresses.ts';
import { expectNoAxeViolations } from '../support/axe.ts';
import { chooseLanguage, expectLanguage } from '../support/language.ts';
import { test } from '../support/test.ts';
import { showTheme, THEMES } from '../support/themes.ts';

for (const [name, theme] of THEMES) {
  for (const view of ['a missing project', 'an unknown address'] as const) {
    test(`A11Y-01 axe finds no violations at ${view}: ${name}`, async ({ page }) => {
      if (view === 'a missing project') await page.goto(PROJECT_ADDRESS);
      else await openUnknownAddress(page);
      await expectLanguage(page, 'en', 'ltr');
      await showTheme(page, theme);
      await expectNoAxeViolations(page);

      await page.getByRole('main').getByRole('link').hover();
      await expectNoAxeViolations(page);

      await chooseLanguage(page, 'Test: right to left');
      await expectLanguage(page, 'ar-XB', 'rtl');
      await expectNoAxeViolations(page);
    });
  }
}
