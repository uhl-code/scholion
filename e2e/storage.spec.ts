// The storage of the device at /dev/storage (M00-09l): the maintainer runs its check on a tablet, and
// here it runs in every engine against the build that is deployed.
import type { Page } from '@playwright/test';
import { expectNoAxeViolations } from './support/axe.ts';
import { component } from './support/gallery.ts';
import { expect, test } from './support/test.ts';

async function openStoragePage(page: Page): Promise<void> {
  await page.goto('/dev/storage');
  await expect(page.getByRole('heading', { level: 1, name: 'Storage' })).toBeVisible();
}
const role = (page: Page) => component(page, 'Two windows').getByRole('status');
const results = (page: Page) => component(page, 'Results').locator('pre');

test.use({ normalWindow: true });

test('STO-01 the storage page says where the data is, whether it is kept and how much there is', async ({
  page,
}) => {
  await openStoragePage(page);
  const status = component(page, 'Status');
  await expect(status).toContainText('The private storage of this browser, on this device');
  await expect(status).toContainText('Not promised.');
  await expect(status).toContainText(/[\d.,]+ MB used of about [\d.,]+ MB/);
  await expect(results(page)).toContainText('Kept: best-effort');

  // What comes back is up to the browser, Firefox asks the user; no answer may break the page.
  await status.getByRole('button', { name: 'Ask the browser to keep it' }).press('Enter');
  await expect(status.getByRole('status')).toHaveText(
    /^(Asked\.|The browser keeps it\.|The browser did not promise it\.)/,
  );
});

test('STO-01 the storage page fits a window of 320 px, with large text as well', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await openStoragePage(page);
  await expect(role(page)).toHaveText('This window writes.');
  for (const fontSize of ['100%', '200%']) {
    const [scroll, client] = await page.evaluate((size) => {
      const root = document.documentElement;
      root.style.fontSize = size;
      return [root.scrollWidth, root.clientWidth];
    }, fontSize);
    expect(scroll, fontSize).toBe(client);
  }
});

test('STO-01 a page without HTTPS says that nothing is stored', async ({ page }) => {
  await page.addInitScript(() => {
    // On loopback the browser gives everything, so what is missing elsewhere is taken away.
    Object.defineProperty(globalThis, 'isSecureContext', { value: false });
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  await openStoragePage(page);
  await expect(page.getByRole('alert')).toContainText('did not come over HTTPS');
  await expect(component(page, 'Check')).toHaveCount(0);
  await expect(component(page, 'Two windows')).toHaveCount(0);
  await component(page, 'Results').getByRole('button', { name: 'Copy results' }).press('Enter');
  await expect(component(page, 'Results').getByRole('status')).toContainText('Select the text');
  await expectNoAxeViolations(page);
});

test.describe('in a private window', () => {
  test.use({ normalWindow: false });

  test('STO-01 the page says so if the browser refuses to store files', async ({
    page,
    browserName,
  }) => {
    // WebKit does refuse there, as Safari does; the others are made to.
    if (browserName !== 'webkit') {
      await page.addInitScript(() => {
        StorageManager.prototype.getDirectory = () =>
          Promise.reject(new DOMException('no files here', 'SecurityError'));
      });
    }
    await openStoragePage(page);
    await expect(page.getByRole('alert')).toContainText('Open the page in a normal window.');
    await expect(results(page)).toContainText('Place: memory of the page (refused)');
    await expect(component(page, 'Check')).toHaveCount(0);
    await expect(component(page, 'Two windows')).toHaveCount(0);
  });
});

test('STO-02 the storage keeps every promise, checked with the keyboard alone', async ({
  page,
}) => {
  // 6 to 18 s here; it waits until the browser gives files free, and CI has little to give.
  test.setTimeout(180_000);
  await openStoragePage(page);
  const check = component(page, 'Check');
  const button = check.getByRole('button', { name: 'Check the storage' });
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(check.getByRole('status')).toHaveText(
    'The storage keeps every promise on this device.',
    { timeout: 150_000 },
  );
  await expect(button).toBeFocused();
  await expect(results(page)).toContainText(/Check: (\d+) of \1 promises kept/);
  await expect(results(page)).toContainText(
    /Upper and lower case: (different names|the same name)/,
  );
  await expectNoAxeViolations(page);
  // The folders of the checks are gone.
  const left = await page.evaluate(async () => {
    const names: string[] = [];
    for await (const name of (await navigator.storage.getDirectory()).keys()) names.push(name);
    return names;
  });
  expect(left.filter((name) => name.startsWith('check-'))).toEqual([]);
});

test('STO-02 of two windows one writes, and the other can take over', async ({ page, context }) => {
  await openStoragePage(page);
  await expect(role(page)).toHaveText('This window writes.');
  const other = await context.newPage();
  await openStoragePage(other);
  await expect(role(other)).toHaveText('Another window writes; this one reads.');

  await component(page, 'Two windows')
    .getByRole('button', { name: 'Tell the others' })
    .press('Enter');
  await expect(results(other)).toContainText('hears that there is something new');

  await component(other, 'Two windows')
    .getByRole('button', { name: 'Write in this window' })
    .press('Enter');
  await expect(role(other)).toHaveText('This window writes.');
  await expect(
    component(other, 'Two windows').getByRole('button', { name: 'Tell the others' }),
  ).toBeFocused();
  await expect(role(page)).toHaveText('Another window writes; this one reads.');
  await expect(results(page)).toContainText(/stored in \d+ ms, to hand over/);
  await expectNoAxeViolations(other);

  await other.close();
  await expect(role(page)).toHaveText('This window writes.');
});

test('STO-02 a window that goes into the background hands over, and writes again in front', async ({
  page,
  context,
}) => {
  // Playwright keeps every page in front.
  const show = (state: DocumentVisibilityState) =>
    page.evaluate((visibilityState) => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: visibilityState,
      });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await openStoragePage(page);
  await expect(role(page)).toHaveText('This window writes.');
  const other = await context.newPage();
  await openStoragePage(other);
  await expect(role(other)).toHaveText('Another window writes; this one reads.');

  await show('hidden');
  await expect(role(other)).toHaveText('This window writes.');
  await expect(results(page)).toContainText('has handed over');
  await other.close();
  await show('visible');
  await expect(role(page)).toHaveText('This window writes.');
});
