// The browsers of the visual projects run in Playwright's container and share the host's network
// (ADR-0015); the network trap must still see everything they send outside loopback.
import { expect, test } from '../support/test.ts';

test('M00-13b the network trap stops remote requests from the browsers in the container', async ({
  browser,
  baseURL,
  networkTrap,
}) => {
  // A context of its own: the failed requests are expected here, and so are the browser's
  // console errors about them, which the console guard of the `context` fixture would report.
  const context = await browser.newContext();
  const page = await context.newPage();
  // A page of the test's own, without the app's content security policy, whose connect-src would
  // stop the requests before they reach the trap; WebKit's bypassCSP does not lift connect-src.
  const blank = new URL('/trap-check', baseURL).href;
  await page.route(blank, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  );
  await page.goto(blank);
  await page.evaluate(async () => {
    await Promise.allSettled([
      fetch('http://192.0.2.1/plain.json'),
      fetch('https://192.0.2.1/tunnel.json'),
    ]);
  });
  await context.close();

  // Taken here, so that the guard after this test does not fail it for what it was meant to see.
  const stopped = networkTrap.endTest();
  networkTrap.beginTest();
  expect(new Set(stopped)).toEqual(
    new Set(['GET http://192.0.2.1/plain.json', 'CONNECT 192.0.2.1:443']),
  );
});
