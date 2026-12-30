// The service worker of the build (ADR-0018): it knows every file that the host serves, and its
// text changes with any of them, which is what tells a browser that there is a newer version.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Version } from '../src/service-worker/contract.ts';
import { notFoundPages } from './not-found-pages.ts';
import { builtVersion, serviceWorker } from './service-worker.ts';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'scholion-service-worker-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function write(files: Record<string, string>): void {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
}

const integrity = (text: string): string =>
  `sha256-${createHash('sha256').update(text).digest('base64')}`;

describe('the files of a version', () => {
  it('PLT-01 every file with an address is in the list, the others are not', () => {
    write({
      'index.html': 'page',
      '404.html': 'page',
      _headers: 'headers',
      _redirects: 'redirects',
      '.assetsignore': '# not deployed\n.vite\n',
      '.vite/manifest.json': '{}',
      'sw.js': 'an earlier one',
      'favicon.svg': 'icon',
      'assets/404.html': '',
      'assets/start-abc.js': 'script',
    });
    expect(builtVersion(dir, '').files).toEqual({
      // The page has the address `/`; the host redirects from its file name.
      '/': integrity('page'),
      '/assets/start-abc.js': integrity('script'),
      '/favicon.svg': integrity('icon'),
    });
  });

  it('PLT-05 the version changes with the content of any file, the headers and its own code', () => {
    write({ 'index.html': 'page', 'favicon.svg': 'icon' });
    const first = builtVersion(dir, '');
    expect(first.id).toMatch(/^[\da-f]{16}$/);
    expect(builtVersion(dir, '')).toEqual(first);
    const ids = [first.id];
    write({ 'favicon.svg': 'another icon' });
    ids.push(builtVersion(dir, '').id);
    // The browser keeps every file with the headers it came with: a stricter security policy alone
    // is a new version too.
    write({ _headers: '/*\n  Content-Security-Policy: none' });
    ids.push(builtVersion(dir, '').id, builtVersion(dir, 'another service worker').id);
    expect(new Set(ids).size).toBe(4);
  });
});

describe('the build', () => {
  const buildApp = (write = true): Promise<unknown> =>
    build({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      build: { write },
      plugins: [notFoundPages(), serviceWorker()],
    });

  it('PLT-01 it ends with a service worker that has the final files, public ones too', async () => {
    write({
      'index.html': '<!doctype html><script type="module" src="/start.js"></script>',
      'start.js': 'document.title = "started";',
      'public/notices.txt': 'notices',
      'public/_headers': '/*\n  X: y',
    });
    await buildApp();
    const code = readFileSync(path.join(dir, 'dist/sw.js'), 'utf8');
    const [first = '', ...rest] = code.split('\n');
    const list = JSON.parse(first.replace(/^const __VERSION__ = |;$/g, '')) as Version;
    expect(list).toEqual(builtVersion(path.join(dir, 'dist'), rest.join('\n')));
    expect(Object.keys(list.files)).toEqual([
      expect.stringMatching(/^\/assets\/index-[\w-]+\.js$/),
      '/',
      '/notices.txt',
    ]);
    // One script without imports, which every browser takes.
    expect(rest.join('\n')).not.toMatch(/\bimport\b|\bexport\b/);
  });

  it('PLT-01 a build in memory needs no folder, and leaves one from before alone', async () => {
    write({
      'index.html': '<!doctype html><script type="module" src="/start.js"></script>',
      'start.js': 'document.title = "started";',
    });
    await buildApp(false);
    expect(existsSync(path.join(dir, 'dist'))).toBe(false);
    write({ 'dist/sw.js': 'the one from before' });
    await buildApp(false);
    expect(readFileSync(path.join(dir, 'dist/sw.js'), 'utf8')).toBe('the one from before');
  });

  it('PLT-01 a build that fails leaves its own error', async () => {
    write({ 'index.html': '<!doctype html><script type="module" src="/none.js"></script>' });
    await expect(buildApp()).rejects.toThrow(/none\.js/);
  });
});
