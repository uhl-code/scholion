// The frame of the app and its first page (M00-05a, docs/ux/principles-and-layout.md).
import type { Locator, Page } from '@playwright/test';
import { APP_NAME } from '@scholion/core';
import { expectNoAxeViolations } from './support/axe.ts';
import { expectFonts } from './support/fonts.ts';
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

for (const width of [320, 390]) {
  test(`A11Y-01 no word of the bar breaks in a window of ${String(width)} px, text twice as large`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 });
    await page.goto('/');
    await expectLanguage(page, 'en', 'ltr');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const bar = page.getByRole('banner');
    const button = bar.getByRole('button');
    for (const language of ['Deutsch', 'Test: longer text', 'Test: right to left', 'English']) {
      await chooseLanguage(page, language);
      const words = await button.evaluate((element) => {
        const lines: [word: string, lines: number][] = [];
        const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (texts.nextNode() !== null) {
          const text = texts.currentNode;
          // Letters only: Firefox gives the direction marks of the pseudo-locale a height of their own.
          for (const { 0: word, index } of (text.textContent ?? '').matchAll(/\p{L}+/gu)) {
            const range = document.createRange();
            range.setStart(text, index);
            range.setEnd(text, index + word.length);
            const tops = [...range.getClientRects()].map(({ top }) => Math.round(top));
            lines.push([word, new Set(tops).size]);
          }
        }
        return lines;
      });
      expect(words.length, language).toBeGreaterThanOrEqual(2);
      expect(
        words.filter(([, lines]) => lines !== 1),
        language,
      ).toEqual([]);
      // It has a line of its own, below the name.
      const [name, box] = [
        await bar.getByText(APP_NAME, { exact: true }).boundingBox(),
        await button.boundingBox(),
      ];
      expect(box?.y, language).toBeGreaterThanOrEqual((name?.y ?? Infinity) + (name?.height ?? 0));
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

/** Counts what moves on the page, which only Chromium reports; the budget is none (docs/tech/quality.md). */
async function countShifts(page: Page): Promise<() => Promise<number[]>> {
  await page.addInitScript(() => {
    const shifts: number[] = [];
    Object.assign(window, { shifts });
    if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) return;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        shifts.push((entry as unknown as { value: number }).value);
    }).observe({ type: 'layout-shift', buffered: true });
  });
  return () => page.evaluate(() => (window as unknown as { shifts: number[] }).shifts);
}

/**
 * Keeps the font files back until `arrive`, and the page's clock still: the app waits for its
 * typefaces, though not for long, and a busy machine must not decide which comes first.
 */
async function holdTypefaces(
  page: Page,
): Promise<{ readonly asked: Promise<unknown>; readonly arrive: () => void }> {
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  const files = Promise.withResolvers<undefined>();
  await page.route('**/*.woff2', async (route) => {
    await files.promise;
    await route.continue();
  });
  return {
    asked: page.waitForRequest('**/*.woff2'),
    arrive: () => {
      files.resolve(undefined);
    },
  };
}

test('M00-05a the app takes over the first paint without a jump', async ({ page }) => {
  await rememberLanguage(page, 'de');
  const shifts = await countShifts(page);
  const typefaces = await holdTypefaces(page);
  // The app waits until the first paint has been measured, on a page that has loaded: Firefox warns
  // when Playwright's trace measures one before its stylesheet has arrived.
  await page.route('**/assets/index-*.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: "addEventListener('start-app', () => import(`${import.meta.url}?late`));",
    }),
  );

  await page.goto('/');
  const places = () =>
    page.evaluate(() =>
      ['header', 'header svg', 'header svg + span', 'main'].map((selector) => {
        const box = document.querySelector(selector)?.getBoundingClientRect();
        return [selector, box?.x, box?.y, box?.height, selector.endsWith('span') || box?.width];
      }),
    );
  const name = page.getByRole('banner').getByText(APP_NAME, { exact: true });
  const width = () => name.evaluate((element) => element.getBoundingClientRect().width);
  await expect(name).toBeVisible();
  const painted = await places();
  expect(painted.flat()).not.toContain(undefined);
  const paintedWidth = await width();

  await page.evaluate(() => dispatchEvent(new Event('start-app')));
  await typefaces.asked;
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(0);
  typefaces.arrive();
  await expectLanguage(page, 'de', 'ltr');
  await expectFonts(page);
  expect(await places()).toEqual(painted);
  // The name was in a stand-in, which takes the room of the typeface within 2 %
  // (docs/ux/design-system.md#typefaces).
  expect(Math.abs((await width()) / paintedWidth - 1)).toBeLessThan(0.02);
  expect(await shifts()).toEqual([]);
});

test('M00-05a typefaces that take long hold the page up for a moment only', async ({ page }) => {
  const typefaces = await holdTypefaces(page);
  // Firefox counts a page as loaded only once its font files are there.
  await page.goto('/', { waitUntil: 'commit' });
  await typefaces.asked;
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveCount(0);
  await page.clock.runFor(200);
  await expect(heading).toBeVisible();

  typefaces.arrive();
  await expectFonts(page);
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

for (const cause of ['no language arrives', 'the app does not start'] as const) {
  test(`M00-05a the page says so when ${cause}`, async ({ page }) => {
    if (cause === 'no language arrives') await breakLanguages(page);
    // For the page the same as a script that never arrives, but `goto` waits for an open request. With
    // one: first-paint.spec.ts.
    else
      await page.route('**/assets/index-*.js', (route) =>
        route.fulfill({ contentType: 'text/javascript', body: '' }),
      );
    await page.goto('/');
    const message = page.getByRole('alert');
    if (cause === 'the app does not start') {
      await expect(page.getByRole('banner')).toBeVisible();
      await expect(message).toBeHidden();
      // Ten seconds later.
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
