// The language of the interface in the built app (docs/tech/i18n.md, M00-08 and M00-08a).
import type { Page } from '@playwright/test';
import { APP_NAME } from '@scholion/core';
import { chooseLanguage, expectLanguage } from './support/language.ts';
import { expect, test } from './support/test.ts';

test.describe('a browser that asks for Austrian German', () => {
  test.use({ locale: 'de-AT' });

  test('I18N-01 the first visit is in German', async ({ page }) => {
    await page.goto('/');

    await expectLanguage(page, 'de', 'ltr');
    await expect(page.getByRole('button', { name: 'Sprache: Deutsch', exact: true })).toBeVisible();
    await expect(page.getByText('Ohne Konto. Alles bleibt auf diesem Gerät.')).toBeVisible();
  });
});

test.describe('a browser that asks for a language without a translation', () => {
  test.use({ locale: 'fr-FR' });

  test('I18N-01 the first visit is in English', async ({ page }) => {
    await page.goto('/');

    await expectLanguage(page, 'en', 'ltr');
    await expect(page.getByText('No account. Everything stays on this device.')).toBeVisible();
  });
});

test('I18N-01 I18N-05 switching to German and to the pseudo-locales', async ({ page }) => {
  await page.goto('/');
  await expectLanguage(page, 'en', 'ltr');

  await chooseLanguage(page, 'Deutsch');
  await expectLanguage(page, 'de', 'ltr');
  await expect(page.getByText('Ohne Konto. Alles bleibt auf diesem Gerät.')).toBeVisible();

  await chooseLanguage(page, 'Test: longer text');
  await expectLanguage(page, 'en-XA', 'ltr');
  await expect(page.getByText(/^\[Ñöö .*\]$/)).toBeVisible();

  await chooseLanguage(page, 'Test: right to left');
  await expectLanguage(page, 'ar-XB', 'rtl');
  const [name, button] = await Promise.all([
    page.getByRole('banner').getByText(APP_NAME, { exact: true }).boundingBox(),
    page.getByRole('button').boundingBox(),
  ]);
  // The page is mirrored: the control that sat on the right is on the left.
  expect(button?.x ?? Infinity).toBeLessThan(40);
  // The mark stands outside of the name, 16 px from the edge, 22 px wide and 12 px away.
  const width = page.viewportSize()?.width ?? 0;
  expect((name?.x ?? 0) + (name?.width ?? 0)).toBeCloseTo(width - 50, 0);

  // So is the open list, which React Aria puts outside the page and gives a direction of its own.
  await page.getByRole('button').click();
  await expect(page.getByRole('option', { name: 'English' })).toHaveCSS('direction', 'rtl');
  await page.keyboard.press('Escape');

  await chooseLanguage(page, 'English');
  await expectLanguage(page, 'en', 'ltr');
});

test('I18N-01 a chosen language is there on the next visit', async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  await page.goto('/');
  await chooseLanguage(page, 'Deutsch');
  await expectLanguage(page, 'de', 'ltr');

  // What the browser has kept, in a new context: a second page of this one is unreliable in
  // Playwright's WebKit (docs/tech/quality.md#end-to-end-tests).
  const later = await browser.newContext({
    ...(baseURL === undefined ? {} : { baseURL }),
    storageState: await context.storageState(),
  });
  const next = await later.newPage();
  await next.goto('/');
  await expectLanguage(next, 'de', 'ltr');
  await later.close();
});

/** Whether the focused element is the button that opens the list. */
test('I18N-05 a language chosen later is fetched when it is needed, not ahead', async ({
  page,
}) => {
  await page.goto('/');
  await expectLanguage(page, 'en', 'ltr');
  const ahead = page.locator('link[rel="modulepreload"]');
  const before = await ahead.count();
  await chooseLanguage(page, 'Test: longer text');
  await expectLanguage(page, 'en-XA', 'ltr');
  // WebKit looks three seconds after the page has loaded whether every script fetched ahead was
  // used, and warns of one that has only just been asked for (vite.config.ts).
  await expect(ahead).toHaveCount(before);
});

const focusOnButton = (page: Page) =>
  expect(page.getByRole('banner').getByRole('button')).toBeFocused();

test('I18N-01 A11Y-02 the language can be chosen with the keyboard alone', async ({
  page,
  browserName,
}) => {
  await page.goto('/');
  await expectLanguage(page, 'en', 'ltr');

  // Safari's Tab skips buttons unless its settings say otherwise; Alt+Tab reaches them.
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await focusOnButton(page);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('option', { name: 'English' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toBeHidden();
  await focusOnButton(page);

  // Down the list, and from the right-to-left page back to its top.
  for (const [key, name, locale, direction] of [
    ['ArrowDown', 'Deutsch', 'de', 'ltr'],
    ['ArrowDown', 'Test: longer text', 'en-XA', 'ltr'],
    ['ArrowDown', 'Test: right to left', 'ar-XB', 'rtl'],
    ['Home', 'English', 'en', 'ltr'],
  ] as const) {
    await page.keyboard.press('Enter');
    await expect(page.getByRole('option', { selected: true })).toBeFocused();
    await page.keyboard.press(key);
    await expect(page.getByRole('option', { name })).toBeFocused();
    await page.keyboard.press('Enter');
    await expectLanguage(page, locale, direction);
    await focusOnButton(page);
    // The bar has a status for updates too, which says nothing here.
    const said = page.getByRole('banner').getByRole('status').filter({ hasText: /\S/ });
    await expect(said).toHaveText(name);
  }
});

test('I18N-01 A11Y-02 the open list has a name in Chromium, which takes none from an inert page', async ({
  page,
  browserName,
}) => {
  await page.goto('/');
  await page.getByRole('banner').getByRole('button').click();
  await expect(page.getByRole('option', { name: 'Deutsch' })).toBeVisible();
  await expect(page.getByRole('listbox', { name: 'Language:' })).toBeVisible();
  if (browserName !== 'chromium') return;

  // Playwright and axe work out names themselves; what a screen reader gets is in the browser's tree.
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send('Accessibility.getFullAXTree');
  const nameOf = (role: string): unknown =>
    nodes.find((node) => !node.ignored && node.role?.value === role)?.name?.value;
  expect([nameOf('dialog'), nameOf('listbox')]).toEqual(['Language:', 'Language:']);
});

for (const [text, fontSize] of [
  ['normal text', '100%'],
  ['text twice as large', '200%'],
] as const) {
  test(`I18N-01 the control is large enough for a finger and stays on a page of 320 px, ${text}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    await page.evaluate((size) => {
      document.documentElement.style.fontSize = size;
    }, fontSize);
    const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
    const button = page.getByRole('banner').getByRole('button');
    for (const language of ['Deutsch', 'Test: longer text', 'Test: right to left', 'English']) {
      await chooseLanguage(page, language);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, language).toBe(320);
      // What leaves the page at its start edge cannot be scrolled to, and no scroll width shows it.
      const box = await button.boundingBox();
      expect(box?.x, language).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? Infinity), language).toBeLessThanOrEqual(320);
      expect(box?.height).toBeGreaterThanOrEqual(touch ? 44 : 32);
      const overflow = await button.evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      );
      expect(overflow, language).toBeLessThanOrEqual(0);
    }
  });
}
