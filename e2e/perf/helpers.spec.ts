// Self-tests of e2e/support/perf.ts: the measurements see what they claim to see.
import { throttleCpu, watchInteractions } from '../support/perf.ts';
import { expectScreen } from '../support/visual.ts';
import { expect, test } from '../support/test.ts';

test('M00-13b Event Timing reports a slow click with its handler time', async ({ page }) => {
  const watch = await watchInteractions(page);
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1 });
  await heading.evaluate((element) => {
    element.addEventListener('click', () => {
      const end = performance.now() + 60;
      while (performance.now() < end) {
        // Busy on purpose: a handler that blocks the main thread for 60 ms.
      }
    });
  });

  await heading.click();
  const { slow } = await watch.take();

  expect(slow).toHaveLength(1);
  expect(slow[0]?.events).toContain('click');
  expect(slow[0]?.processing).toBeGreaterThanOrEqual(60);
  expect(slow[0]?.latency).toBeGreaterThanOrEqual(60);
});

test('M00-13b CPU throttling slows the page’s main thread', async ({ page }) => {
  await page.goto('/');
  // A fixed amount of work, timed in the page; the first run warms up the compiler.
  const work = (): Promise<number> =>
    page.evaluate(() => {
      const start = performance.now();
      let sum = 0;
      for (let index = 0; index < 5_000_000; index += 1) sum = (sum + index * index) % 1_000_003;
      if (sum < 0) throw new Error('unreachable');
      return performance.now() - start;
    });
  await work();
  const normal = Math.min(await work(), await work());

  await throttleCpu(page, 4);
  const throttled = Math.min(await work(), await work());

  expect(
    throttled / normal,
    `${normal.toFixed(1)} ms, throttled ${throttled.toFixed(1)} ms`,
  ).toBeGreaterThanOrEqual(2.5);
});

test('M00-13b screens are compared only in the visual projects', async ({ page }) => {
  // The perf project runs Chromium on the host, whose rendering differs from the container's.
  await page.goto('/');

  await expect(expectScreen(page, 'placeholder-light')).rejects.toThrow(
    'compares screens only in the visual projects',
  );
});
