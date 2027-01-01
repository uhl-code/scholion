// PLT-05: a newer version of the app waits until the user asks for it
// (docs/tech/platforms-release.md#web-app-pwa).
import type { Page } from '@playwright/test';
import { expectLanguage } from './support/language.ts';
import { expect, test, visit } from './support/offline.ts';
import { versionOf } from './support/site.ts';
import { pressUpdate, updateNotice as notice } from './support/update-notice.ts';

// A trace here has everything but its snapshots of the page: Playwright takes one right after a press,
// in the middle of the reload that the press starts, and Firefox warns of a layout that comes early.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } });

/** Lets the browser look for a newer version, as it does by itself when the app is opened. */
const lookForUpdate = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });

/** A mark that only this document carries. */
const markDocument = (page: Page): Promise<void> =>
  page.evaluate(() => {
    document.documentElement.dataset['e2e'] = 'same document';
  });
const isSameDocument = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.dataset['e2e'] === 'same document');

test('PLT-05 never reloads without user action', async ({ page, site }) => {
  await visit(page, site);
  await markDocument(page);
  await expect(notice(page)).toHaveCount(0);

  await site.deploy('0000000000000002');
  await lookForUpdate(page);
  await expect(notice(page)).toBeVisible();
  await expect(
    page.getByRole('status').filter({ hasText: 'An update of the app is ready.' }),
  ).toBeAttached();
  // The version of the page still answers, and goes on without a network of its own.
  expect(await isSameDocument(page)).toBe(true);
  expect(
    await page.evaluate(async () => {
      const text = await (await fetch('/')).text();
      return text.includes('e2e-version');
    }),
  ).toBe(false);

  await pressUpdate(page);
  await expect(versionOf(page)).toHaveAttribute('content', '0000000000000002');
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test('PLT-05 the keyboard alone starts the newer version', async ({ page, site }) => {
  await visit(page, site);
  await site.deploy('0000000000000002');
  await lookForUpdate(page);
  await expect(notice(page)).toBeVisible();
  // Before the choice of language, as it stands there.
  await page.getByRole('banner').getByRole('button').last().focus();
  await page.keyboard.press('Shift+Tab');
  await expect(notice(page)).toBeFocused();
  const isIcon = (await notice(page).getAttribute('aria-label')) !== null;
  await page.keyboard.press('Enter');
  if (isIcon) {
    await expect(page.getByRole('menuitem', { name: 'Update app' })).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await expect(versionOf(page)).toHaveAttribute('content', '0000000000000002');
});

test('PLT-05 a second window keeps its version whole until its user reloads it', async ({
  page,
  context,
  site,
}) => {
  await visit(page, site);
  const german = await page.evaluate(async () => {
    for (const name of await caches.keys()) {
      for (const { url } of await (await caches.open(name)).keys()) {
        if (!url.includes('/assets/messages-')) continue;
        if ((await (await caches.match(url))?.text())?.includes('Sprache') === true) {
          return new URL(url).pathname;
        }
      }
    }
    return '';
  });
  expect(german).toMatch(/^\/assets\/messages-/);
  const second = await context.newPage();
  await second.goto(`${site.origin}/`);
  await expectLanguage(second, 'en', 'ltr');
  await markDocument(second);

  // The newer version has the texts under another name, and the host no longer knows the old one.
  await site.deploy('0000000000000003', { gone: german });
  await lookForUpdate(page);
  await pressUpdate(page);
  await expect(versionOf(page)).toHaveAttribute('content', '0000000000000003');
  // In the service worker's keeping: the browser's HTTP cache may hold a copy too, for a while.
  expect(
    await second.evaluate(async (path) => (await caches.match(path)) !== undefined, german),
  ).toBe(true);

  await expect(notice(second)).toBeVisible();
  expect(await isSameDocument(second)).toBe(true);
  await second
    .getByRole('banner')
    .getByRole('button', { name: /English/ })
    .click();
  await second.getByRole('option', { name: 'Deutsch' }).click();
  await expect(second.locator('html')).toHaveAttribute('lang', 'de');
  expect(await isSameDocument(second)).toBe(true);

  await pressUpdate(second, 'de');
  await expect(versionOf(second)).toHaveAttribute('content', '0000000000000003');
});

test('PLT-05 a version still being loaded survives the step to the one before it', async ({
  page,
  context,
  site,
}) => {
  await visit(page, site);
  await site.deploy('0000000000000002');
  await lookForUpdate(page);
  await expect(notice(page)).toBeVisible();

  // The next one arrives slowly, and the user takes the one that is there.
  const arrive = site.hold('/favicon.svg');
  await site.deploy('0000000000000003');
  await lookForUpdate(page);
  await pressUpdate(page);
  await expect(versionOf(page)).toHaveAttribute('content', '0000000000000002');
  arrive();
  await expect(notice(page)).toBeVisible();

  await pressUpdate(page);
  await expect(versionOf(page)).toHaveAttribute('content', '0000000000000003');
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
  await site.goOffline();
  // In another window: Firefox reports an error when a page is left while its icon still loads.
  const later = await context.newPage();
  await later.goto(`${site.origin}/`);
  await expect(versionOf(later)).toHaveAttribute('content', '0000000000000003');
  await expect(later.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
});

test('PLT-05 a reload by the user leaves a version that does not start', async ({ page, site }) => {
  await visit(page, site);
  await site.deploy('0000000000000002', { isBroken: true });
  await lookForUpdate(page);
  await pressUpdate(page);
  await expect(versionOf(page)).toHaveAttribute('content', '0000000000000002');
  await expect(page.getByRole('banner').getByRole('button')).toHaveCount(0);

  await site.deploy('0000000000000003');
  await lookForUpdate(page);
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await navigator.serviceWorker.getRegistration())?.waiting !== null,
      ),
    )
    .toBe(true);
  await page.reload();
  await expect(versionOf(page)).toHaveAttribute('content', '0000000000000003');
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
});
