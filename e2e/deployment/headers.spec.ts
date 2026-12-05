// ENC-09 on the deployed site (M00-15c): Cloudflare serves the build it was given, unchanged, with
// every header the local model of the deployment sends — `vite preview` applying the same
// `_headers` (apps/web/config/headers.ts), under which every end-to-end test runs — over HTTPS
// only, and adds no cookie and no address for the report group of the policy.
import type { APIResponse } from '@playwright/test';
import {
  expectedOnDeployment,
  headerMap,
  parseHsts,
  policyDirectives,
  policyHeaders,
  reportGroups,
} from './target.ts';
import { expect, test } from './test.ts';

/** A hashed name no build produces: Cloudflare answers it with 404, as any missing file. */
const MISSING = '/assets/deployment-test-missing.js';
/** Files that configure the deployment or stay out of it; Cloudflare must never serve them. */
const WITHHELD = ['/_headers', '/.assetsignore', '/.vite/manifest.json'];
/** The report group of the Trusted Types policy, which must stay without an address. */
const NOWHERE = 'nowhere';
const ONE_YEAR = 31_536_000;

const headersOf = (response: APIResponse): Map<string, string> =>
  headerMap(response.headersArray());

test('ENC-09 serves the security headers and HTTPS only', async ({
  build,
  deployed,
  local,
  origin,
}) => {
  const served: Map<string, string>[] = [];

  for (const [path, status] of [
    ['/', 200],
    [build.script, 200],
    [MISSING, 404],
  ] as const) {
    await test.step(path, async () => {
      const response = await deployed.get(path);
      expect(response.status(), path).toBe(status);
      const headers = headersOf(response);
      served.push(headers);
      // A browser that revalidates its copy takes the headers of the 304 into it: they must not
      // bring back Cloudflare's NEL or a report address (checked below with the others).
      const etag = headers.get('etag');
      if (status === 200 && etag !== undefined) {
        const revalidated = await deployed.get(path, { headers: { 'if-none-match': etag } });
        expect(revalidated.status(), `${path} revalidated`).toBe(304);
        served.push(headersOf(revalidated));
      }
      const expected = expectedOnDeployment(policyHeaders((await local.get(path)).headersArray()));
      // The model answers a missing file with index.html and no-cache until M00-05a
      // (docs/tech/security-privacy-legal.md#supply-chain); Cloudflare gives it the rule of its
      // path, the year-long one of a hashed script, which browsers keep for a 404 too
      // (docs/tech/platforms-release.md#web-app-pwa).
      if (path === MISSING) {
        const script = headerMap((await local.get(build.script)).headersArray());
        expected.set('cache-control', script.get('cache-control') ?? '');
      }
      expect(expected.size, `${path}: the model sends the policy`).toBeGreaterThan(5);
      for (const [name, value] of expected)
        expect(headers.get(name), `${path}: ${name}`).toBe(value);
    });
  }

  for (const path of WITHHELD) {
    const response = await deployed.get(path);
    expect(response.status(), path).toBe(404);
    served.push(headersOf(response));
  }

  await test.step('HTTPS only', () => {
    const [page] = served;
    const hsts = parseHsts(page?.get('strict-transport-security') ?? '');
    expect(hsts.maxAge).toBeGreaterThanOrEqual(ONE_YEAR);
    expect(hsts.includeSubDomains).toBe(true);
    // Until the own domain exists (D-10): `.dev` is on every browser's HSTS preload list, so no
    // browser asks for this host over plain HTTP. With the own domain this fails, and a test of
    // Cloudflare's redirect from http:// takes its place.
    expect(new URL(origin).hostname).toMatch(/\.dev$/);
    const policy = policyDirectives(page?.get('content-security-policy') ?? '');
    expect(policy.has('upgrade-insecure-requests')).toBe(true);
    // The opt-in services are reached over HTTPS only (docs/tech/encryption.md#in-transit-enc-09).
    for (const source of policy.get('connect-src') ?? []) {
      expect(source).toMatch(/^('self'|https:\/\/[^/*]+)$/);
    }
  });

  await test.step('no cookie, no Network Error Logging, no report address', () => {
    for (const headers of served) {
      expect(headers.has('set-cookie')).toBe(false);
      // The site's own NEL alone: given it, Cloudflare adds neither its NEL nor its Report-To
      // (docs/tech/security-privacy-legal.md#headers-and-content-security-policy).
      expect(headers.get('nel')).toBe('{"max_age":0}');
      // No group has an address, `nowhere` included, so Trusted Types reports stay in the console.
      expect(reportGroups(headers)).toEqual([]);
    }
    expect(served[0]?.get('content-security-policy-report-only')).toMatch(
      new RegExp(`report-to ${NOWHERE}$`),
    );
  });
});

test('M00-15c serves the build unchanged: nothing injected into the page or its script', async ({
  build,
  deployed,
  local,
}) => {
  // The fixture waited until the page matched; Cloudflare's analytics beacon, e-mail obfuscation
  // or minification would change these bytes.
  expect(await (await deployed.get('/')).text()).toBe(build.page);
  const [script, model] = await Promise.all([deployed.get(build.script), local.get(build.script)]);
  expect((await script.body()).equals(await model.body())).toBe(true);
});
