// The end-to-end tests run under the policy of the deployment (M00-15b): `vite preview` serves the
// rules of apps/web/public/_headers as Cloudflare does (apps/web/config/headers.ts, whose tests
// prove every rule arrives). Here the browser itself receives them, in every engine and device, so
// that a violation of the policy in any end-to-end test reaches the console guard.
import { expect, test } from './support/test.ts';

test('ENC-09 the preview serves the policy of the deployment', async ({ page, request }) => {
  const script = page.waitForResponse((response) => /\/assets\/[^/]+\.js$/.test(response.url()));
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  // allHeaders, because headers() leaves out some security-related ones.
  const headers = (await response?.allHeaders()) ?? {};
  const policy = headers['content-security-policy'] ?? '';
  for (const directive of [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "frame-ancestors 'none'",
  ]) {
    expect(policy).toContain(directive);
  }
  // Left out only on this plain-HTTP server, where WebKit would ask for every script over HTTPS.
  expect(policy).not.toContain('upgrade-insecure-requests');
  expect(headers).toMatchObject({
    'content-security-policy-report-only': "require-trusted-types-for 'script'; report-to nowhere",
    'x-content-type-options': 'nosniff',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
    'referrer-policy': 'no-referrer',
    'cache-control': 'no-cache',
  });

  const scriptHeaders = await (await script).allHeaders();
  expect(scriptHeaders['content-security-policy']).toBe(policy);
  expect(scriptHeaders['cache-control']).toBe('public, max-age=31536000, immutable');

  // Cloudflare reads _headers and never serves it.
  expect((await request.get('/_headers')).status()).toBe(404);
});

test('M00-05c a missing script answers 404, never the page', async ({ request }) => {
  const missing = await request.get('/assets/missing-Abc123.js');
  expect(missing.status()).toBe(404);
  expect(missing.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
});

test('ENC-09 the browser enforces the policy: an inline script is refused, with a console error', async ({
  browser,
  baseURL,
}) => {
  // A context of its own: the refusal and the browser's console error about it are expected here,
  // and the console guard of the `context` fixture would report them.
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(message.text());
  });
  await page.goto(baseURL ?? '/');
  const ran = await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'document.documentElement.dataset.inlineRan = "yes"';
    document.head.append(script);
    return document.documentElement.dataset['inlineRan'] === 'yes';
  });
  expect(ran).toBe(false);
  // What the console guard counts in every other test: an error or warning naming the policy.
  await expect
    .poll(() => errors.some((text) => /content[ -]security[ -]policy/i.test(text)))
    .toBe(true);
  await context.close();
});
