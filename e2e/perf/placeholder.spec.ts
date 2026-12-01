import { interactionPercentile, throttleCpu, watchInteractions } from '../support/perf.ts';
import { expect, test } from '../support/test.ts';

/** Interaction to next paint, p75 (docs/tech/quality.md#performance-budgets). */
const INP_BUDGET_MS = 100;

test('M00-13b taps and keys on the placeholder page stay within the INP budget at 4× CPU throttling', async ({
  page,
}, testInfo) => {
  const watch = await watchInteractions(page);
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toBeVisible();
  await throttleCpu(page, 4);

  const rounds = 10;
  for (let round = 0; round < rounds; round += 1) {
    await heading.tap();
    await page.keyboard.press('a');
  }
  const timings = await watch.take();

  expect(timings.supported, 'Event Timing in Chromium').toBe(true);
  // Every tap and every key press is one interaction.
  expect(timings.count).toBe(2 * rounds);
  const p75 = interactionPercentile(
    timings.slow.map(({ latency }) => latency),
    2 * rounds,
    75,
  );
  await testInfo.attach('interactions.json', {
    body: JSON.stringify({ cpuThrottling: 4, interactions: 2 * rounds, p75, ...timings }, null, 2),
    contentType: 'application/json',
  });
  expect(p75).toBeLessThanOrEqual(INP_BUDGET_MS);
});
