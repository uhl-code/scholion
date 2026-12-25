// Addresses inside the app and beyond it (M00-05d, docs/tech/platforms-release.md#web-app-pwa).
import type { Page } from '@playwright/test';
import { APP_NAME } from '@scholion/core';
import { openUnknownAddress, PROJECT_ADDRESS, UNKNOWN_ADDRESS } from './support/addresses.ts';
import { chooseLanguage, expectLanguage } from './support/language.ts';
import { expect, test } from './support/test.ts';

const NOT_HERE = 'This project is not on this device';
const UNKNOWN = 'There is no page at this address';
const QUESTION = 'What question should this work answer?';

const heading = (page: Page) => page.getByRole('main').getByRole('heading', { level: 1 });
const toStart = (page: Page) => page.getByRole('main').getByRole('link');

/** Safari's Tab skips links and buttons unless its settings say otherwise; Alt+Tab reaches them. */
const nextControl = (page: Page) =>
  page.keyboard.press(
    page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab',
  );

test('M00-05d the address of a project opens directly', async ({ page }) => {
  const response = await page.goto(PROJECT_ADDRESS);
  expect(response?.status()).toBe(200);
  await expect(heading(page)).toHaveText(NOT_HERE);
  await expect(page).toHaveTitle(`${NOT_HERE} – ${APP_NAME}`);
});

// Playwright's WebKit warns about every second document of a tab (docs/tech/quality.md).
test('M00-05d a reload stays at the address, outside WebKit', async ({ page, browserName }) => {
  await page.goto(PROJECT_ADDRESS);
  await expect(heading(page)).toHaveText(NOT_HERE);
  if (browserName === 'webkit') return;
  // 304: the page is checked with the server and has not changed.
  const response = await page.reload();
  expect([200, 304]).toContain(response?.status());
  await expect(heading(page)).toHaveText(NOT_HERE);
  await expect(page).toHaveURL(PROJECT_ADDRESS);
});

test('M00-05d the app itself says that it does not know an address', async ({ page }) => {
  await openUnknownAddress(page);
  await expect(heading(page)).toHaveText(UNKNOWN);
  await expect(page).toHaveTitle(`${UNKNOWN} – ${APP_NAME}`);
  await expect(page).toHaveURL(UNKNOWN_ADDRESS);
});

test('M00-05d, A11Y-02 the way to the start and back needs only the keyboard and no new page', async ({
  page,
}) => {
  const documents: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest()) documents.push(request.url());
  });
  await page.goto(PROJECT_ADDRESS);
  await expect(heading(page)).toHaveText(NOT_HERE);

  // Past the choice of the language in the bar.
  await nextControl(page);
  await nextControl(page);
  await expect(toStart(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText(QUESTION);
  await expect(heading(page)).toBeFocused();
  await expect(page).toHaveURL('/');
  await expect(page).toHaveTitle(APP_NAME);

  await page.goBack();
  await expect(heading(page)).toHaveText(NOT_HERE);
  await expect(heading(page)).toBeFocused();
  await expect(page).toHaveURL(PROJECT_ADDRESS);
  // Tab goes on from the heading, not from the top of the page.
  await nextControl(page);
  await expect(toStart(page)).toBeFocused();

  await page.goForward();
  await expect(heading(page)).toHaveText(QUESTION);
  await expect(heading(page)).toBeFocused();
  expect(documents).toHaveLength(1);
});

test('M00-05d, A11Y-02 going back with the list of languages open closes it', async ({ page }) => {
  await page.goto(PROJECT_ADDRESS);
  await toStart(page).click();
  await expect(heading(page)).toHaveText(QUESTION);
  const list = page.getByRole('listbox');

  for (const [step, title] of [
    [() => page.goBack(), NOT_HERE],
    [() => page.goForward(), QUESTION],
  ] as const) {
    await page.getByRole('banner').getByRole('button').click();
    await expect(list).toBeVisible();
    await step();
    await expect(list).toBeHidden();
    await expect(heading(page)).toHaveText(title);
    await expect(heading(page)).toBeFocused();
  }
});

test('M00-05d the way to the start works by touch or mouse', async ({ page, hasTouch }) => {
  await page.goto(PROJECT_ADDRESS);
  await (hasTouch ? toStart(page).tap() : toStart(page).click());
  await expect(heading(page)).toHaveText(QUESTION);
  await expect(page).toHaveURL('/');
});

for (const width of [320, 600, 1440]) {
  test(`M00-05d an empty state fits a window of ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await page.goto(PROJECT_ADDRESS);
    await expectLanguage(page, 'en', 'ltr');
    const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);

    for (const language of ['Deutsch', 'Test: longer text', 'Test: right to left']) {
      await chooseLanguage(page, language);
      for (const fontSize of ['100%', '200%']) {
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size;
        }, fontSize);
        const label = `${language}, text at ${fontSize}`;
        const [scroll, client] = await page.evaluate(() => {
          const root = document.documentElement;
          return [root.scrollWidth, root.clientWidth];
        });
        expect(scroll, label).toBe(client);
        for (const element of [
          heading(page),
          page.getByRole('main').getByRole('paragraph'),
          toStart(page),
        ]) {
          const box = await element.boundingBox();
          expect(box?.x, label).toBeGreaterThanOrEqual(0);
          expect((box?.x ?? 0) + (box?.width ?? Infinity), label).toBeLessThanOrEqual(client);
        }
        const target = await toStart(page).boundingBox();
        expect(target?.height, label).toBeGreaterThanOrEqual(touch ? 44 : 36);
      }
    }
  });
}

test('M00-05d a language chosen on an empty state changes the title of the page', async ({
  page,
}) => {
  await page.goto(PROJECT_ADDRESS);
  await chooseLanguage(page, 'Deutsch');
  await expect(page).toHaveTitle(`Dieses Projekt ist nicht auf diesem Gerät – ${APP_NAME}`);
});
