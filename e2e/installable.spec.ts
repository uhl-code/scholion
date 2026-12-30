// PLT-01: the app can be installed (docs/tech/platforms-release.md#web-app-pwa). Lighthouse no longer
// checks this, so Chromium is asked itself.
import { expect, test as base, visit } from './support/offline.ts';

const test = base.extend<object, { channel: string | undefined }>({
  // The slim Chromium of the other tests never reports an installability error, whatever the page.
  channel: [
    async ({ browserName }, use) => {
      await use(browserName === 'chromium' ? 'chromium' : undefined);
    },
    { scope: 'worker' },
  ],
});

test('PLT-01 Chromium finds nothing that keeps the app from being installed', async ({
  page,
  context,
  site,
  browserName,
}) => {
  if (browserName !== 'chromium') return;
  const devtools = await context.newCDPSession(page);
  const problems = async (): Promise<string[]> => {
    const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors');
    return installabilityErrors.map(({ errorId }) => errorId);
  };
  // The empty page, or silence would prove nothing.
  expect(await problems()).toContain('not-from-secure-origin');

  await visit(page, site);
  // Every context of a test is a private window, in which Chromium installs nothing.
  expect(await problems()).toEqual(['in-incognito']);
  const { errors, data } = await devtools.send('Page.getAppManifest');
  expect(errors).toEqual([]);
  expect(JSON.parse(data ?? '{}')).toMatchObject({
    display: 'standalone',
    launch_handler: { client_mode: 'focus-existing' },
  });
});

test('PLT-01 the system finds an icon for every purpose, and the page its colours', async ({
  page,
  site,
}) => {
  await page.goto(`${site.origin}/`);
  const manifest = await page.request.get(`${site.origin}/manifest.webmanifest`);
  expect(manifest.headers()['content-type']).toMatch(/^application\/manifest\+json/);
  const { icons } = (await manifest.json()) as { icons: { src: string; sizes: string }[] };
  const touchIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  for (const { src, sizes } of [...icons, { src: touchIcon ?? '', sizes: '180x180' }]) {
    // The browser itself says that it can read the image, and how large it is.
    const size = await page.evaluate(async (address) => {
      const bitmap = await createImageBitmap(await (await fetch(address)).blob());
      return `${String(bitmap.width)}x${String(bitmap.height)}`;
    }, src);
    expect(size, src).toBe(sizes);
  }

  // The browser's own bars have the ground of the app's bar, whatever theme the system asks for.
  for (const colorScheme of ['light', 'dark'] as const) {
    for (const contrast of ['no-preference', 'more'] as const) {
      await page.emulateMedia({ colorScheme, contrast });
      const [bars, ground] = await page.evaluate(() => {
        const first = [
          ...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
        ].find(({ media }) => matchMedia(media).matches);
        const probe = document.createElement('div');
        document.body.append(probe);
        const computed = [first?.content ?? '', 'var(--color-gesso)'].map((color) => {
          probe.style.color = color;
          return getComputedStyle(probe).color;
        });
        probe.remove();
        return computed;
      });
      expect(bars, `${colorScheme}, contrast ${contrast}`).toBe(ground);
    }
  }
});
