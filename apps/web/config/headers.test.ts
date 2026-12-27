// `vite preview` answers as Cloudflare does (M00-15b, M00-05c): the rules of `_headers` on their own,
// then a real preview server on small builds with this app's `_headers` and `.assetsignore`.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import http, { type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deploymentHeaders, forPlainHttp, headersFor, parseHeaders } from './headers.ts';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));

describe('the rules of _headers', () => {
  const rules = parseHeaders(
    [
      '# comment',
      '/*',
      '  X-A: everywhere',
      '  X-B: one',
      '/assets/*',
      '  X-B: two',
      '/',
      '  X-C: page',
    ].join('\n'),
  );

  it('M00-15b a splat matches every path below it, an exact pattern only itself', () => {
    expect(Object.fromEntries(headersFor(rules, '/'))).toEqual({
      'x-a': 'everywhere',
      'x-b': 'one',
      'x-c': 'page',
    });
    expect(headersFor(rules, '/assets/deep/file.js').get('x-c')).toBeUndefined();
    expect(headersFor(rules, '/assetsx/file.js').get('x-b')).toBe('one');
    expect(headersFor(rules, '/index.html').get('x-c')).toBeUndefined();
  });

  it('M00-15b a header that several matching rules set gets their values joined, as on Cloudflare', () => {
    expect(headersFor(rules, '/assets/file.js').get('x-b')).toBe('one, two');
  });

  it('M00-15b refuses what Cloudflare would read differently from this reader', () => {
    for (const text of [
      'https://example.org/*\n  X-A: a',
      '/:name/*\n  X-A: a',
      '/*/x/*\n  X-A: a',
      '/*\n  ! X-A',
      '/*\n  X-A a',
      '  X-A: before any path',
      '/*\n  X-A: a\n  x-a: b',
      '/*\n  X-A: a\n/*\n  X-B: b',
    ]) {
      expect(() => parseHeaders(text), text).toThrow(/_headers/);
    }
  });

  it('M00-15b over plain HTTP the policy loses upgrade-insecure-requests and nothing else', () => {
    const policy = "default-src 'self'; upgrade-insecure-requests; base-uri 'none'";
    const plain = forPlainHttp(
      parseHeaders(`/*\n  Content-Security-Policy: ${policy}\n  X-A: a\n/assets/*\n  X-B: b`),
    );
    expect(Object.fromEntries(headersFor(plain, '/assets/x.js'))).toEqual({
      'content-security-policy': "default-src 'self'; base-uri 'none'",
      'x-a': 'a',
      'x-b': 'b',
    });
  });
});

describe('vite preview with the deployment headers', () => {
  const rules = parseHeaders(readFileSync(path.join(PUBLIC, '_headers'), 'utf8'));
  /** The rules as this plain-HTTP preview serves them (see forPlainHttp). */
  const served = forPlainHttp(rules);
  const everywhere = served.get('/*') ?? new Map<string, string>();
  const SCRIPT = '/assets/index-Abc123.js';
  const HTML = '<!doctype html><title>t</title>';
  const close: (() => Promise<unknown>)[] = [];

  afterAll(async () => {
    for (const end of close) await end();
  });

  /** A build as `vite build` leaves it, with the real `.assetsignore` and these files. */
  function build(files: Readonly<Record<string, string>>): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'scholion-headers-'));
    close.push(() => rm(dir, { recursive: true, force: true }));
    const dist = path.join(dir, 'dist');
    mkdirSync(path.join(dist, 'assets'), { recursive: true });
    mkdirSync(path.join(dist, '.vite'));
    copyFileSync(path.join(PUBLIC, '.assetsignore'), path.join(dist, '.assetsignore'));
    for (const [name, text] of Object.entries({
      'index.html': HTML,
      [SCRIPT]: 'export {};',
      'sw.js': '',
      'icon.svg': '<svg/>',
      '.vite/manifest.json': '{}',
      ...files,
    }))
      writeFileSync(path.join(dist, name), text);
    return dir;
  }

  const HEADERS = { _headers: readFileSync(path.join(PUBLIC, '_headers'), 'utf8') };
  const REDIRECTS = { _redirects: readFileSync(path.join(PUBLIC, '_redirects'), 'utf8') };

  interface Answer {
    status: number;
    headers: IncomingHttpHeaders;
    body: string;
  }
  type Ask = (target: string, options?: http.RequestOptions) => Promise<Answer>;

  /** Serves the build; asks with the path as given: fetch would resolve `..` and `%2e` before. */
  async function start(dir: string): Promise<Ask> {
    const server = await preview({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: [deploymentHeaders()],
      preview: { host: '127.0.0.1', port: 0, open: false },
    });
    close.unshift(() => server.close());
    const { port } = server.httpServer.address() as AddressInfo;
    return (target, options) =>
      new Promise((resolve, reject) => {
        http
          .request({ host: '127.0.0.1', port, path: target, ...options }, (response) => {
            let body = '';
            response.setEncoding('utf8');
            response.on('data', (chunk: string) => (body += chunk));
            response.on('end', () => {
              resolve({ status: response.statusCode ?? 0, headers: response.headers, body });
            });
          })
          .on('error', reject)
          .end();
      });
  }

  let get: Ask;
  beforeAll(async () => {
    get = await start(build(HEADERS));
  });

  /** The headers arrive with exactly these values. */
  function expectHeaders(answer: Answer, headers: ReadonlyMap<string, string>, at: string): void {
    expect(headers.size, at).toBeGreaterThan(0);
    for (const [name, value] of headers) {
      expect(answer.headers[name], `${name} at ${at}`).toBe(value);
    }
  }

  it('ENC-09 every rule of _headers arrives on the paths it names, with the rule for all paths', async () => {
    // The real policy upgrades insecure requests; only this plain-HTTP server leaves that out.
    expect(rules.get('/*')?.get('content-security-policy')).toContain('upgrade-insecure-requests');
    expect([...served.keys()]).toEqual([
      '/*',
      '/assets/*',
      '/',
      '/index.html',
      '/sw.js',
      '/project/*',
      '/dev/*',
    ]);
    for (const [pattern, headers] of served) {
      const target = pattern.replace('*', 'index-Abc123.js');
      const answer = await get(target);
      expectHeaders(answer, headers, target);
      expectHeaders(answer, everywhere, target);
    }
    for (const target of ['/', SCRIPT, '/sw.js']) {
      expect((await get(target)).status, target).toBe(200);
    }
    // The query is not part of the path a rule matches.
    expectHeaders(await get('/?v=1'), served.get('/') ?? new Map<string, string>(), '/?v=1');
  });

  it('ENC-09 a revalidated file keeps its headers', async () => {
    const etag = (await get(SCRIPT)).headers.etag;
    expect(etag).toBeDefined();
    const again = await get(SCRIPT, { headers: { 'If-None-Match': etag ?? '' } });
    expect(again.status).toBe(304);
    expectHeaders(again, served.get('/assets/*') ?? new Map<string, string>(), SCRIPT);
    expectHeaders(again, everywhere, SCRIPT);
  });

  it('M00-15b _headers, .assetsignore and what it keeps out answer 404, as on Cloudflare', async () => {
    for (const target of [
      '/_headers',
      '/.assetsignore',
      '/.vite/manifest.json',
      // The same files under other spellings of their paths, which Cloudflare also answers with 404.
      '//_headers',
      '///_headers',
      '/assets/../_headers',
      '/./.assetsignore',
      '/%5Fheaders',
      '/assets/%2e%2e/_headers',
      '//.vite/manifest.json',
      '/assets/%2E%2E/.vite/manifest.json',
      '/_headers/',
      '/_headers/./',
      '//_headers/',
      '/.assetsignore/',
      '/_headers#x',
      '/.assetsignore#x',
      '/.vite%5Cmanifest.json',
      '/.VITE/manifest.json',
      // Targets that name no file: one that does not decode, one in absolute form.
      '/%E0%A4%A',
      'http://127.0.0.1/_headers',
    ]) {
      const answer = await get(target);
      expect(answer.status, target).toBe(404);
      expect(answer.body, target).toBe('');
      expectHeaders(answer, everywhere, target);
    }
  });

  it('M00-05c no method but GET and HEAD gets a file, least of all a withheld one', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
      for (const [target, status] of [
        [SCRIPT, 405],
        ['/_headers', 404],
        ['/.vite/manifest.json', 404],
      ] as const) {
        const answer = await get(target, { method });
        expect([answer.status, answer.body], `${method} ${target}`).toEqual([status, '']);
        expectHeaders(answer, everywhere, target);
      }
    }
  });

  it('M00-15b like Cloudflare the preview sends no CORS headers, not even to a loopback origin', async () => {
    const headers = { Origin: 'http://localhost:5173' };
    const answer = await get('/', { headers });
    expect(answer.status).toBe(200);
    expect(answer.headers['access-control-allow-origin']).toBeUndefined();
    const preflight = await get('/', { method: 'OPTIONS', headers });
    expect(preflight.status).toBe(405);
    expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
    expectHeaders(preflight, everywhere, 'OPTIONS /');
  });

  it('M00-05c a missing file answers 404 under the rule of its path, not with the page', async () => {
    const script = await get('/assets/missing-Abc123.js');
    expect([script.status, script.body]).toEqual([404, '']);
    expectHeaders(script, served.get('/assets/*') ?? new Map<string, string>(), 'missing script');
    expectHeaders(script, everywhere, 'missing script');

    const elsewhere = await get('/missing');
    expect([elsewhere.status, elsewhere.body]).toEqual([404, '']);
    expect(elsewhere.headers['cache-control']).toBeUndefined();
  });

  it('M00-05c /index.html leads to the page, with the query', async () => {
    for (const [target, location] of [
      ['/index.html', '/'],
      ['/index.html?v=1', '/?v=1'],
    ] as const) {
      const answer = await get(target);
      expect([answer.status, answer.headers.location, answer.body]).toEqual([307, location, '']);
      expect(answer.headers['cache-control']).toBe('no-cache');
      expectHeaders(answer, everywhere, target);
    }
  });

  it('M00-05c a file without a cache rule is checked with the server, as on Cloudflare', async () => {
    const icon = await get('/icon.svg');
    expect(icon.status).toBe(200);
    expect(icon.headers['cache-control']).toBe('public, max-age=0, must-revalidate');
  });

  it('M00-05c an address inside the app answers with the page, any other with the 404 page', async () => {
    const dir = build({
      ...HEADERS,
      ...REDIRECTS,
      '404.html': '<!doctype html><title>not found</title>',
      'assets/404.html': '',
    });
    const ask = await start(dir);
    for (const target of ['/project/x', '/project/x/y?z=1', '/project/']) {
      const answer = await ask(target);
      expect([answer.status, answer.body], target).toEqual([200, HTML]);
      expect(answer.headers['content-type'], target).toMatch(/^text\/html/);
      expect(answer.headers['cache-control'], target).toBe('no-cache');
      expectHeaders(answer, everywhere, target);
      const etag = answer.headers.etag ?? '';
      expect((await ask(target, { headers: { 'If-None-Match': etag } })).status, target).toBe(304);
    }

    const missing = await ask('/missing');
    expect(missing.status).toBe(404);
    expect(missing.body).toContain('not found');
    expect(missing.headers).toMatchObject({
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=0, must-revalidate',
    });
    expectHeaders(missing, everywhere, '/missing');
    const head = await ask('/missing', { method: 'HEAD' });
    expect([head.status, head.body]).toEqual([404, '']);
    expect(head.headers['content-length']).toBe(missing.headers['content-length']);

    const script = await ask('/assets/missing-Abc123.js');
    // Without a body: this rule would keep a copy of the page in the browser for a year.
    expect([script.status, script.body]).toEqual([404, '']);
    expect(script.headers['cache-control']).toBe('public, max-age=31536000, immutable');

    // A new build while the server runs.
    writeFileSync(path.join(dir, 'dist/assets/late-Abc123.js'), 'export {};');
    expect((await ask('/assets/late-Abc123.js')).status).toBe(200);
  });

  it('M00-15b the preview refuses to start without _headers rather than serve no policy', async () => {
    await expect(start(build({}))).rejects.toThrow(/_headers is missing/);
  });

  it('M00-05c the preview refuses to start with rules or pages it would answer otherwise', async () => {
    await expect(start(build({ ...HEADERS, _redirects: '/old /new 301' }))).rejects.toThrow(
      /_redirects/,
    );
    await expect(start(build({ ...HEADERS, 'about.html': HTML }))).rejects.toThrow(/about\.html/);
  });
});
