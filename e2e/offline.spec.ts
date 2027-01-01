// PLT-01: the app starts offline (docs/tech/platforms-release.md#web-app-pwa).
import { PROJECT_ADDRESS, UNKNOWN_ADDRESS } from './support/addresses.ts';
import { expectFonts } from './support/fonts.ts';
import { expectLanguage } from './support/language.ts';
import { expect, test, visit } from './support/offline.ts';

const QUESTION = 'What question should this work answer?';

test('PLT-01 the app starts offline after the first visit, at every address', async ({
  page,
  context,
  site,
}) => {
  await visit(page, site);
  await page.close();
  await site.goOffline();

  // Each address in a window of its own: Firefox reports an error when a page is left while the
  // service worker still hands over its icon, and nothing tells a test when the icon is there.
  const later = await context.newPage();
  const response = await later.goto(`${site.origin}/`);
  await expect(later.getByRole('heading', { level: 1, name: QUESTION })).toBeVisible();
  // The page keeps the policy it came with.
  expect(response?.headers()['content-security-policy']).toContain("default-src 'self'");

  for (const address of [PROJECT_ADDRESS, UNKNOWN_ADDRESS]) {
    const another = await context.newPage();
    await another.goto(site.origin + address);
    await expect(another.getByRole('main').getByRole('link')).toBeVisible();
  }
  // A file of the app at its own address is that file.
  const file = await context.newPage();
  await file.goto(`${site.origin}/third-party-notices.txt`);
  await expect(file.locator('body')).toContainText('react-dom');
});

test('PLT-01 the first visit already goes on without a network', async ({ page, site }) => {
  await visit(page, site);
  await site.goOffline();

  // Its texts are a file of their own that nothing has asked for yet.
  await page.getByRole('banner').getByRole('button').click();
  await page.getByRole('option', { name: 'Deutsch' }).click();
  await expectLanguage(page, 'de', 'ltr');
});

test('PLT-01 the host does not learn which script someone writes in', async ({
  page,
  context,
  site,
}) => {
  await visit(page, site);
  await page.close();
  // The page of the first visit itself still fetches fonts past the service worker in WebKit
  // (docs/tech/platforms-release.md#web-app-pwa).
  const later = await context.newPage();
  await later.goto(`${site.origin}/`);
  await expectLanguage(later, 'en', 'ltr');
  await expectFonts(later);
  site.forget();

  const loaded = await later.evaluate(async () => {
    const text = 'λόγος';
    const paragraph = document.createElement('p');
    paragraph.style.fontFamily = 'var(--font-writing)';
    paragraph.textContent = text;
    document.querySelector('main')?.append(paragraph);
    // Without the stand-ins behind it, which name fonts that a system may not have.
    const [family] = getComputedStyle(paragraph).fontFamily.split(',');
    const faces = await document.fonts.load(`16px ${family ?? ''}`, text);
    return faces.map(({ status }) => status);
  });
  expect(loaded.length).toBeGreaterThan(0);
  expect(new Set(loaded)).toEqual(new Set(['loaded']));
  expect(site.requests).toEqual([]);
});

test('PLT-01 a file that arrives changed is not kept, and the app works on', async ({
  page,
  site,
}) => {
  // As when a new version is put up while the service worker loads the old one's files.
  site.corrupt('/favicon.svg');
  await page.goto(`${site.origin}/`);
  await expectLanguage(page, 'en', 'ltr');
  // The service worker has been there, which alone asks for this icon, and has given up.
  await expect.poll(() => site.requests).toContain('/icons/maskable-512.png');
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return registration?.installing ?? registration?.waiting ?? registration?.active ?? null;
      }),
    )
    .toBeNull();
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
  expect(await page.evaluate(async () => (await caches.match('/favicon.svg')) === undefined)).toBe(
    true,
  );
});
