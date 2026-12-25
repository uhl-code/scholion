// The frame of the app and its first page (M00-05a, docs/ux/principles-and-layout.md).
import type { Locator, Page } from '@playwright/test';
import { APP_NAME } from '@scholion/core';
import { expectNoAxeViolations } from './support/axe.ts';
import {
  breakLanguages,
  chooseLanguage,
  expectLanguage,
  rememberLanguage,
} from './support/language.ts';
import { expect, test } from './support/test.ts';

/** What a visitor must be able to see or use on the first page. */
const contents = (page: Page) => [
  page.getByRole('banner').getByText(APP_NAME, { exact: true }),
  page.getByRole('banner').getByRole('button'),
  page.getByRole('main').getByRole('heading', { level: 1 }),
  ...[0, 1].map((index) => page.getByRole('main').getByRole('paragraph').nth(index)),
];

/**
 * Uses a control that loads the page again and waits for its request. The answer keeps the page
 * that is there: Playwright's WebKit warns about every second document of a tab
 * (docs/tech/quality.md#end-to-end-tests).
 */
async function expectReload(page: Page, control: Locator): Promise<void> {
  const address = page.url();
  await page.route(address, (route) => route.fulfill({ status: 204 }));
  const [request] = await Promise.all([page.waitForRequest(address), control.click()]);
  expect(request.isNavigationRequest()).toBe(true);
}

for (const width of [320, 600, 1024, 1440, 2560]) {
  test(`M00-05a the first page fits a window of ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await page.goto('/');
    await expectLanguage(page, 'en', 'ltr');

    for (const language of ['Deutsch', 'Test: longer text', 'Test: right to left']) {
      await chooseLanguage(page, language);
      for (const fontSize of ['100%', '200%']) {
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size;
        }, fontSize);
        const label = `${language}, text at ${fontSize}`;
        // Not the width of the window, from which a visible scrollbar takes its part.
        const [scroll, client] = await page.evaluate(() => {
          const root = document.documentElement;
          return [root.scrollWidth, root.clientWidth];
        });
        expect(scroll, label).toBe(client);
        // What leaves the page at its start edge cannot be scrolled to, and no width shows it.
        for (const element of contents(page)) {
          const box = await element.boundingBox();
          expect(box?.x, label).toBeGreaterThanOrEqual(0);
          expect((box?.x ?? 0) + (box?.width ?? Infinity), label).toBeLessThanOrEqual(client);
        }
      }
    }
  });
}

test('M00-05a an open page follows the system from light to dark and back', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expectLanguage(page, 'en', 'ltr');
  const colors = () =>
    page.evaluate(() => {
      const background = (selector: string): string => {
        const element = document.querySelector(selector);
        return element === null ? '' : getComputedStyle(element).backgroundColor;
      };
      return { bar: background('header'), page: background('main') };
    });

  // `gesso` and `vellum` of either theme (docs/ux/design-system.md#colour).
  const light = { bar: 'rgb(246, 247, 245)', page: 'rgb(255, 255, 255)' };
  const dark = { bar: 'rgb(20, 24, 33)', page: 'rgb(26, 31, 42)' };
  expect(await colors()).toEqual(light);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(colors).toEqual(dark);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(colors).toEqual(light);
});

test('M00-05a the app takes over the first paint without a jump', async ({ page, browserName }) => {
  await rememberLanguage(page, 'de');
  await page.addInitScript(() => {
    const shifts: number[] = [];
    Object.assign(window, { shifts });
    if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) return;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        shifts.push((entry as unknown as { value: number }).value);
    }).observe({ type: 'layout-shift', buffered: true });
  });
  // The script waits until the first paint has been measured.
  let release = (): void => undefined;
  const measured = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/assets/index-*.js', async (route) => {
    await measured;
    await route.continue();
  });

  await page.goto('/', { waitUntil: 'commit' });
  const places = () =>
    page.evaluate(() =>
      ['header', 'header svg', 'header svg + span', 'main'].map((selector) => {
        const box = document.querySelector(selector)?.getBoundingClientRect();
        return [selector, box?.x, box?.y, box?.width, box?.height];
      }),
    );
  await expect(page.getByRole('banner').getByText(APP_NAME, { exact: true })).toBeVisible();
  // `document.fonts.ready` waits for the script too, so this names the typeface of the bar.
  await page.evaluate(() => document.fonts.load("500 15px 'Atkinson Hyperlegible Next'"));
  const painted = await places();
  expect(painted.flat()).not.toContain(undefined);

  release();
  await expectLanguage(page, 'de', 'ltr');
  await page.evaluate(() => document.fonts.ready);
  expect(await places()).toEqual(painted);

  // Only Chromium counts what moves; the budget is none (docs/tech/quality.md).
  if (browserName !== 'chromium') return;
  expect(await page.evaluate(() => (window as unknown as { shifts: number[] }).shifts)).toEqual([]);
});

test('M00-05a a language that does not load leaves the bar and the page in their places', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto('/');
  await expectLanguage(page, 'en', 'ltr');
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const bar = page.getByRole('banner');
  const before = await bar.boundingBox();

  await breakLanguages(page);
  await bar.getByRole('button').click();
  await page.getByRole('option', { name: 'Deutsch' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('could not be loaded');
  // A message in the bar would cover the page of a low window.
  expect(await bar.boundingBox()).toEqual(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    await page.evaluate(() => document.documentElement.clientWidth),
  );

  await expectReload(page, page.getByRole('button', { name: 'Reload the page' }));
});

for (const cause of ['no language arrives', 'its script does not arrive'] as const) {
  test(`M00-05a the page says so when ${cause}`, async ({ page }) => {
    if (cause === 'no language arrives') await breakLanguages(page);
    // Never answered: a request that is still open when the connection has long gone.
    else await page.route('**/assets/index-*.js', () => undefined);
    await page.goto('/', { waitUntil: 'commit' });
    const message = page.getByRole('alert');
    if (cause === 'its script does not arrive') {
      await expect(page.getByRole('banner')).toBeVisible();
      await expect(message).toBeHidden();
      // Ten seconds later. Playwright's WebKit draws no frame before the script has arrived, so
      // nobody would see it there (docs/roadmap/M00-foundation.md, M00-07).
      await page.evaluate(() => {
        for (const animation of document.getAnimations()) animation.finish();
      });
    }
    await expect(message).toContainText('The page has not loaded yet.');
    await expect(message).toContainText('Die Seite ist noch nicht geladen.');

    // Below the bar and inside the page.
    const [bar, text] = [await page.getByRole('banner').boundingBox(), await message.boundingBox()];
    const width = page.viewportSize()?.width ?? 0;
    expect([bar?.x, bar?.width]).toEqual([0, width]);
    expect(text?.y).toBeGreaterThanOrEqual(bar?.height ?? Infinity);
    expect(text?.width).toBeGreaterThan(Math.min(280, width));
    await expectNoAxeViolations(page);

    // Firefox warns about the open request that a click would end, and the link is the same.
    if (cause === 'its script does not arrive') return;
    await expectReload(page, message.getByRole('link', { name: 'neu laden' }));
  });
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('M00-05a the page says what it needs', async ({ page }) => {
    await page.goto('/');
    // Playwright's searches for text and roles leave out what is inside of <noscript>.
    const texts = page.locator('noscript p');
    await expect(texts).toHaveCount(2);
    for (const [index, text] of ['This app needs', 'Diese App braucht'].entries()) {
      await expect(texts.nth(index)).toBeInViewport({ ratio: 1 });
      expect(await texts.nth(index).innerText()).toContain(`${text} JavaScript`);
    }
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});
