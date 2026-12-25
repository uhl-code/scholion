// Which file answers which address (M00-05c); headers.test.ts asks a real preview server the same.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  answerFor,
  deployedFiles,
  parseAssetsIgnore,
  parseRedirects,
  requestAddress,
} from './addresses.ts';

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** A folder with these files, all empty. */
function build(files: readonly string[]): string {
  const root = mkdtempSync(path.join(tmpdir(), 'scholion-addresses-'));
  roots.push(root);
  for (const file of files) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), '');
  }
  return root;
}

describe('the deployment files', () => {
  it('M00-15b .assetsignore holds plain names only', () => {
    expect(parseAssetsIgnore('# comment\n.vite\n\n')).toEqual(['.vite']);
    for (const text of ['*.map', 'dir/file', '!keep', '..']) {
      expect(() => parseAssetsIgnore(text), text).toThrow(/assetsignore/);
    }
  });

  it('M00-15b a deployment file or an ignored name is not deployed, whatever its case and depth', () => {
    const root = build([
      '_headers',
      '_REDIRECTS',
      '.assetsignore',
      '.vite/manifest.json',
      'assets/.VITE',
      'assets/_headers',
      'assets/index.js',
      'index.html',
    ]);
    symlinkSync(path.join(root, '_headers'), path.join(root, 'link.txt'));
    expect([...deployedFiles(root, ['.vite'])].sort()).toEqual([
      '/assets/_headers',
      '/assets/index.js',
      '/index.html',
    ]);
  });

  it('M00-05c refuses a build with further pages, whose addresses Cloudflare would shorten', () => {
    for (const file of ['about.html', 'help/index.html']) {
      expect(() => deployedFiles(build(['index.html', file]), []), file).toThrow(/further pages/);
    }
    expect(deployedFiles(build(['404.html', 'assets/404.html']), []).size).toBe(2);
  });

  it('M00-05c refuses a file whose name has a second spelling in an address', () => {
    for (const file of ['_headers#x', 'a?b', 'a b', 'a%20b', 'ä.txt']) {
      expect(() => deployedFiles(build([file]), []), file).toThrow(/plain file names/);
    }
  });

  it('M00-05c _redirects holds only the addresses inside the app, answered with the page', () => {
    expect(parseRedirects('')).toEqual([]);
    expect(parseRedirects('# comment\n/project/* / 200\n\n  /dev/gallery/*   /  200  \n')).toEqual([
      '/project/*',
      '/dev/gallery/*',
    ]);
    for (const text of [
      // wrangler drops both as endless loops, because /index.html leads to / by itself.
      '/* /index.html 200',
      '/project/* /index.html 200',
      '/* / 200',
      '/project/* /',
      '/project/* / 302',
      '/project / 200',
      '/project/:id / 200',
      '/project/*/text / 200',
      'https://example.org/* / 200',
      '/project/* https://example.org 200',
      '/assets/* / 200',
      '/assets/deep/* / 200',
      '/project/* / 200\n/project/* / 200',
    ]) {
      expect(() => parseRedirects(text), text).toThrow(/_redirects/);
    }
  });
});

it('M00-05c messages keep line breaks of a refused file out of the log', () => {
  const forged = 'x\r::error::forged';
  for (const refuse of [
    () => parseAssetsIgnore(forged),
    () => parseRedirects(forged),
    () => deployedFiles(build(['x\n::error::forged.html']), []),
  ]) {
    expect(refuse).toThrow(/\\[rn]::error::forged/);
  }
});

describe('the answer to an address', () => {
  it('M00-15b a request names a path on this site, without dot segments', () => {
    for (const [target, pathname, search] of [
      ['/a/b.js?v=1', '/a/b.js', '?v=1'],
      ['//_headers', '//_headers', ''],
      ['//example.org/x', '//example.org/x', ''],
      ['/assets/../_headers', '/_headers', ''],
      ['/assets/%2e%2e/%5Fheaders', '/%5Fheaders', ''],
      ['/../../etc', '/etc', ''],
      ['/_headers#x', '/_headers', ''],
    ] as const) {
      const address = requestAddress(target);
      expect([address?.pathname, address?.search], target).toEqual([pathname, search]);
    }
    expect(requestAddress('http://127.0.0.1/_headers')).toBeUndefined();
    expect(requestAddress('*')).toBeUndefined();
  });

  const files = new Set(['/index.html', '/404.html', '/assets/index-abc.js', '/project/file.js']);
  const page = { status: 200, file: '/index.html' };
  const missing = { status: 404, file: '/404.html' };

  // As Cloudflare's asset worker answered for such a build (wrangler 4.176.0 on this machine,
  // `not_found_handling: 404-page`, 2026-12-25).
  it.each([
    ['/', page],
    ['/index.html', { status: 307, location: '/' }],
    ['/index', { status: 307, location: '/' }],
    ['/index/', { status: 307, location: '/index' }],
    ['/index/index.html', { status: 307, location: '/index' }],
    ['/404', { status: 200, file: '/404.html' }],
    ['/404.html', { status: 307, location: '/404' }],
    ['/404/', { status: 307, location: '/404' }],
    ['/404/index', { status: 307, location: '/404' }],
    ['/project/', page],
    ['/project/x', page],
    ['/project/x/y', page],
    // The rewrite counts, not the file.
    ['/project/file.js', page],
    ['/project', missing],
    ['/foo', missing],
    ['/foo/bar', missing],
    ['/assets', missing],
    ['/assets/', missing],
    ['/assets/index-abc.js', { status: 200, file: '/assets/index-abc.js' }],
    ['/assets/index-abc.js/', missing],
    ['/assets/missing.js', missing],
    ['/_redirects', missing],
    // Another spelling leads to the one address, and a rewrite holds only for its own.
    ['//', { status: 307, location: '/' }],
    ['//assets/index-abc.js', { status: 307, location: '/assets/index-abc.js' }],
    ['/assets/%69ndex-abc.js', { status: 307, location: '/assets/index-abc.js' }],
    ['/%70roject/x', { status: 307, location: '/project/x' }],
    ['//project/x', { status: 307, location: '/project/x' }],
    ['/project/%E0%A4%A', page],
    ['//example.org/x', { status: 307, location: '/example.org/x' }],
    ['/%5Fheaders', { status: 307, location: '/_headers' }],
    ['/%E0%A4%A', { status: 307, location: '/%25E0%25A4%25A' }],
  ])('M00-05c to %s is the one Cloudflare gives', (pathname, answer) => {
    expect(answerFor(pathname, ['/project/*'], files)).toEqual(answer);
  });

  it('M00-05c the page for missing files is the nearest one above the address', () => {
    const own = new Set([...files, '/assets/404.html']);
    for (const pathname of ['/assets/missing.js', '/assets/', '/assets/deep/x']) {
      expect(answerFor(pathname, [], own), pathname).toEqual({
        status: 404,
        file: '/assets/404.html',
      });
    }
    for (const pathname of ['/assets', '/missing', '/missing/x']) {
      expect(answerFor(pathname, [], own), pathname).toEqual(missing);
    }
    expect(answerFor('/assets/404', [], own)).toEqual({ status: 200, file: '/assets/404.html' });
  });

  it('M00-05c without a page for missing files the answer is empty', () => {
    const [onlyPage, none] = [new Set(['/index.html']), { status: 404, file: undefined }];
    for (const pathname of ['/404', '/404.html', '/project/x', '/index.html/', '//_headers']) {
      expect(answerFor(pathname, [], onlyPage), pathname).toEqual(none);
    }
  });
});
