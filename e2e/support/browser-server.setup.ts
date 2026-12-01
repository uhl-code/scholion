// Project `browser-server`: runs before any visual project, and only when one is selected
// (docs/decisions/0015-visual-baselines-in-playwright-container.md).
import { startBrowserServer } from './browser-server.ts';
import { test } from './test.ts';

test('M00-13b the browsers of the visual projects start in Playwright’s container', async () => {
  await startBrowserServer();
});
