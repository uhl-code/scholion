// The page of the spike lab that holds the app's script back (M00-07b), in every engine on phone and
// tablet, as it is deployed. What it measures is the finding: WebKit paints nothing as long as the page
// knows a font file that has not loaded. M00-16 removes it.
import type { Page } from '@playwright/test';
import { APP_NAME } from '@scholion/core';
import { expectNoAxeViolations } from '../support/axe.ts';
import { LAB_ORIGIN } from '../support/lab.ts';
import { expect, test } from '../support/test.ts';

// No trace: it takes a picture of the page with every step, and Firefox warns when the layout is asked
// for before the stylesheet is there, which here it often is not.
test.use({ serviceWorker: true, trace: 'off' });

interface Visit {
  readonly page: string;
  readonly paintedMs: number | null;
  readonly scriptMs: number;
  readonly saw: string;
}

const workers = (page: Page) =>
  page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);

test('M00-07b the slow visit shows the first page twice and says when it was painted', async ({
  page,
  browserName,
}) => {
  await page.goto(`${LAB_ORIGIN}/slow-visit/?hold=2000`);
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Run' }).click();
  for (const path of ['app', 'fonts-later']) {
    await page.waitForURL(`**/slow-visit/${path}/`, { waitUntil: 'commit' });
    await expect(page.locator('header').getByText(APP_NAME)).toBeVisible();
    await page.getByRole('button', { name: 'A bar with the name', exact: true }).click();
  }
  const json = page.getByRole('textbox', { name: 'Results as JSON' });
  await expect(json).toBeVisible();
  const { results } = JSON.parse(await json.inputValue()) as { results: readonly Visit[] };
  expect(results.map(({ page: path, saw }) => [path, saw])).toEqual([
    ['app', 'bar'],
    ['fonts-later', 'bar'],
  ]);
  for (const { scriptMs } of results) expect(scriptMs).toBeGreaterThan(2000);
  // WebKit paints the page as it is only when the script is there.
  const isEarly = results.map(({ paintedMs, scriptMs }) => (paintedMs ?? scriptMs) < 1500);
  expect(isEarly).toEqual([browserName !== 'webkit', true]);
  await expectNoAxeViolations(page);
  expect(await workers(page)).toBe(0);
});

test('M00-07b a slow visit that is given up leaves nothing behind once the page is open again', async ({
  page,
}) => {
  await page.goto(`${LAB_ORIGIN}/slow-visit/?hold=0`);
  await page.getByRole('button', { name: 'Run' }).click();
  await expect(page.getByRole('heading', { name: 'What was on the screen' })).toBeVisible();
  expect(await workers(page)).toBe(1);

  const another = await page.context().newPage();
  await another.goto(`${LAB_ORIGIN}/slow-visit/`);
  await expect(another.getByRole('button', { name: 'Run' })).toBeVisible();
  expect(await workers(another)).toBe(0);
});
