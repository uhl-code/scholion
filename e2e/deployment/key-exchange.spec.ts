// ENC-09: the browsers of the tests agree on hybrid post-quantum key exchange with the deployment
// (docs/tech/encryption.md#in-transit-enc-09). Cloudflare's trace page reports what the
// connection negotiated; Safari on the iPad and Chrome on the reference phone are read by hand,
// because Playwright's WebKit does not use Apple's TLS stack (PROGRESS.md records them).
import { TRACE_PATH, parseTrace } from './target.ts';
import { expect, test } from './test.ts';

test('ENC-09 negotiates hybrid post-quantum key exchange', async ({ page, browser }) => {
  test.info().annotations.push({
    type: 'browser',
    description: `${browser.browserType().name()} ${browser.version()}`,
  });
  const response = await page.goto(TRACE_PATH);
  expect(response?.status()).toBe(200);
  // Cloudflare's own text, reached directly: a redirect or an HTML page here would be someone
  // else's content in the test browser.
  expect(response?.request().redirectedFrom()).toBeNull();
  expect(response?.url()).toBe(new URL(TRACE_PATH, page.url()).href);
  expect(await response?.headerValue('content-type')).toMatch(/^text\/plain\b/);
  const trace = parseTrace((await response?.text()) ?? '');
  expect(trace.get('visit_scheme')).toBe('https');
  expect(trace.get('tls')).toBe('TLSv1.3');
  expect(trace.get('kex')).toBe('X25519MLKEM768');
});
