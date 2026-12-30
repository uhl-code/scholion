// Choosing the language of the interface as a user does, for the specs of every view.
import { expect, type Page } from '@playwright/test';

/** Waits until the app shows the language; before that, the page is the static first paint. */
export async function expectLanguage(
  page: Page,
  locale: string,
  direction: 'ltr' | 'rtl',
): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('html')).toHaveAttribute('dir', direction);
  await expect(page.getByRole('banner').getByRole('button')).toBeVisible();
}

/** Opens the list of languages, the last button of the bar, and picks one by its own name. */
export async function chooseLanguage(page: Page, name: string): Promise<void> {
  await page.getByRole('banner').getByRole('button').last().click();
  await page.getByRole('option', { name, exact: true }).click();
  await expect(page.getByRole('banner').getByRole('button', { name })).toBeVisible();
}

/** Before the first visit: the language is the one chosen on an earlier one (web: ui-language.ts). */
export async function rememberLanguage(page: Page, locale: string): Promise<void> {
  await page.addInitScript((choice) => {
    localStorage.setItem('scholion.ui-language', choice);
  }, locale);
}

/** From now on the texts of a language do not arrive intact, as on a broken connection. */
export async function breakLanguages(page: Page): Promise<void> {
  await page.route('**/assets/messages-*.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: 'throw new Error("incomplete");' }),
  );
}
