// What a visitor sees before the app's script has arrived (docs/ux/design-system.md#typefaces), in the
// built app, in every engine.
import { APP_NAME } from '@scholion/core';
import { expectLanguage } from './support/language.ts';
import { expect, test } from './support/test.ts';

// No trace: it takes a picture of the page with every step, and Firefox warns when the layout is asked
// for before the page has loaded, which it has not while its script is on its way.
test.use({ trace: 'off' });

test('M00-07b the page shows itself while its script is still on its way', async ({ page }) => {
  const script = Promise.withResolvers<undefined>();
  await page.route('**/assets/index-*.js', async (route) => {
    await script.promise;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });

  // Nothing but this says what the browser has painted: a locator finds text that nobody can see yet.
  const painted = () =>
    page.evaluate(() => performance.getEntriesByName('first-contentful-paint').length);
  await expect.poll(painted, { message: 'the first paint' }).toBe(1);
  await expect(page.getByRole('banner').getByText(APP_NAME, { exact: true })).toBeVisible();

  script.resolve(undefined);
  await expectLanguage(page, 'en', 'ltr');
});
