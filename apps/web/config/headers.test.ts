// `vite preview` serves the deployment's headers as Cloudflare does (M00-15b): the rules on their own,
// then a real preview server on a small build with this app's `_headers` and `.assetsignore`.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http, { type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview, type PreviewServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  deploymentHeaders,
  forPlainHttp,
  headersFor,
  isWithheld,
  parseAssetsIgnore,
  parseHeaders,
  requestPath,
} from './headers.ts';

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

  it('M00-15b .assetsignore holds plain names only, which keep out a file or folder at any depth', () => {
    expect(parseAssetsIgnore('# comment\n.vite\n\n')).toEqual(['.vite']);
    for (const text of ['*.map', 'dir/file', '!keep', '..']) {
      expect(() => parseAssetsIgnore(text), text).toThrow(/assetsignore/);
    }
    expect(isWithheld('/_headers', [])).toBe(true);
    expect(isWithheld('/.assetsignore', [])).toBe(true);
    expect(isWithheld('/assets/_headers', [])).toBe(false);
    expect(isWithheld('/.vite/manifest.json', ['.vite'])).toBe(true);
    expect(isWithheld('/assets/.vite', ['.vite'])).toBe(true);
    expect(isWithheld('/assets/index.js', ['.vite'])).toBe(false);
    // As Vite's file server reads them: a trailing slash, another case, Windows' trailing dots.
    expect(isWithheld('/_headers/', [])).toBe(true);
    expect(isWithheld('/_REDIRECTS', [])).toBe(true);
    expect(isWithheld('/.assetsignore. ', [])).toBe(true);
    expect(isWithheld('/.VITE/manifest.json', ['.vite'])).toBe(true);
  });

  it('M00-15b a request names its path decoded, without query, dot segments or repeated slashes', () => {
    expect(requestPath('/a/b.js?v=1')).toBe('/a/b.js');
    expect(requestPath('//_headers')).toBe('/_headers');
    expect(requestPath('/assets/../_headers')).toBe('/_headers');
    expect(requestPath('/assets/%2e%2e/%5Fheaders')).toBe('/_headers');
    expect(requestPath('/./a//b/')).toBe('/a/b/');
    expect(requestPath('/../../etc')).toBe('/etc');
    expect(requestPath('')).toBe('/');
    expect(requestPath('/%E0%A4%A')).toBeUndefined();
    expect(requestPath('http://127.0.0.1/_headers')).toBeUndefined();
    expect(requestPath('/_headers#x')).toBe('/_headers');
    expect(requestPath('/.vite%5Cmanifest.json')).toBe('/.vite/manifest.json');
  });
});

describe('vite preview with the deployment headers', () => {
  const rules = parseHeaders(readFileSync(path.join(PUBLIC, '_headers'), 'utf8'));
  /** The rules as this plain-HTTP preview serves them (see forPlainHttp). */
  const served = forPlainHttp(rules);
  const everywhere = served.get('/*') ?? new Map<string, string>();
  const SCRIPT = '/assets/index-Abc123.js';
  let root = '';
  let server: PreviewServer | undefined;
  let port = 0;

  /** A build as `vite build` leaves it, with the real `_headers` and `.assetsignore`. */
  function build(withHeaders: boolean): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'scholion-headers-'));
    const dist = path.join(dir, 'dist');
    mkdirSync(path.join(dist, 'assets'), { recursive: true });
    mkdirSync(path.join(dist, '.vite'));
    writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>t</title>');
    writeFileSync(path.join(dist, SCRIPT), 'export {};');
    writeFileSync(path.join(dist, 'sw.js'), '');
    writeFileSync(path.join(dist, '.vite', 'manifest.json'), '{}');
    copyFileSync(path.join(PUBLIC, '.assetsignore'), path.join(dist, '.assetsignore'));
    if (withHeaders) copyFileSync(path.join(PUBLIC, '_headers'), path.join(dist, '_headers'));
    return dir;
  }

  const start = (dir: string): Promise<PreviewServer> =>
    preview({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: [deploymentHeaders()],
      preview: { host: '127.0.0.1', port: 0, open: false },
    });

  beforeAll(async () => {
    root = build(true);
    server = await start(root);
    port = (server.httpServer.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await server?.close();
    rmSync(root, { recursive: true, force: true });
  });

  interface Answer {
    status: number;
    headers: IncomingHttpHeaders;
    body: string;
  }

  /** A GET with the path exactly as given; fetch would resolve `..` and `%2e` before sending. */
  function get(target: string, headers: Record<string, string> = {}): Promise<Answer> {
    return new Promise((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port, path: target, headers }, (response) => {
          let body = '';
          response.setEncoding('utf8');
          response.on('data', (chunk: string) => (body += chunk));
          response.on('end', () => {
            resolve({ status: response.statusCode ?? 0, headers: response.headers, body });
          });
        })
        .on('error', reject);
    });
  }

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
    expect([...served.keys()]).toEqual(['/*', '/assets/*', '/', '/index.html', '/sw.js']);
    for (const [pattern, headers] of served) {
      const target = pattern.replace('*', 'index-Abc123.js');
      const answer = await get(target);
      expectHeaders(answer, headers, target);
      expectHeaders(answer, everywhere, target);
    }
    for (const target of ['/', '/index.html', SCRIPT, '/sw.js']) {
      expect((await get(target)).status, target).toBe(200);
    }
    // The query is not part of the path a rule matches.
    expectHeaders(await get('/?v=1'), served.get('/') ?? new Map<string, string>(), '/?v=1');
  });

  it('ENC-09 a revalidated file keeps its headers', async () => {
    const etag = (await get(SCRIPT)).headers.etag;
    expect(etag).toBeDefined();
    const again = await get(SCRIPT, { 'If-None-Match': etag ?? '' });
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
      `http://127.0.0.1:${String(port)}/_headers`,
    ]) {
      const answer = await get(target);
      expect(answer.status, target).toBe(404);
      expect(answer.body, target).toBe('');
      expectHeaders(answer, everywhere, target);
    }
  });

  it('M00-15b like Cloudflare the preview sends no CORS headers, not even to a loopback origin', async () => {
    const origin = { Origin: 'http://localhost:5173' };
    const answer = await get('/', origin);
    expect(answer.status).toBe(200);
    expect(answer.headers['access-control-allow-origin']).toBeUndefined();
    const preflight = await new Promise<Answer>((resolve, reject) => {
      http
        .request(
          { host: '127.0.0.1', port, path: '/', method: 'OPTIONS', headers: origin },
          (response) => {
            response.resume();
            response.on('end', () => {
              resolve({ status: response.statusCode ?? 0, headers: response.headers, body: '' });
            });
          },
        )
        .on('error', reject)
        .end();
    });
    expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
    expectHeaders(preflight, everywhere, 'OPTIONS /');
  });

  it('M00-15b the preview refuses to start without _headers rather than serve no policy', async () => {
    const dir = build(false);
    try {
      await expect(start(dir)).rejects.toThrow(/_headers is missing/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('M00-15b the preview refuses to start with a _redirects whose rules it would not apply', async () => {
    const dir = build(true);
    writeFileSync(path.join(dir, 'dist', '_redirects'), '/old /new 301\n');
    try {
      await expect(start(dir)).rejects.toThrow(/_redirects is not applied/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
