// Self-tests of e2e/support/visual.ts: expectScreen refuses screens that would not be comparable.
// Each case fails before the screenshot is taken, so no baseline is written for it.
import { expectScreen } from '../support/visual.ts';
import { expect, test } from '../support/test.ts';

test('M00-13b expectScreen refuses a name that is not lowercase words joined by hyphens', async ({
  page,
}) => {
  await page.goto('/');

  await expect(expectScreen(page, 'Placeholder Light')).rejects.toThrow(
    'Screen names are lowercase words joined by hyphens',
  );
});

test('M00-13b expectScreen refuses a page whose font failed to load', async ({
  browser,
  baseURL,
}) => {
  // A context of its own: the browser's console message about the broken font is expected here.
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(baseURL ?? '/');
  await page.evaluate(async () => {
    const face = new FontFace('Broken Serif', 'url(data:font/woff2;base64,AAAAAAAA)');
    document.fonts.add(face);
    await face.load().catch(() => undefined);
  });

  await expect(expectScreen(page, 'broken-font')).rejects.toThrow('fonts that failed to load');
  await context.close();
});

test('M00-13b expectScreen refuses a page that does not prefer reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');

  await expect(expectScreen(page, 'moving')).rejects.toThrow('the page prefers reduced motion');
});
