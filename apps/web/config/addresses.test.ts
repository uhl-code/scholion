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
  requestPath,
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
    for (const file of ['about.html', 'help/index.html', 'assets/404.html']) {
      expect(() => deployedFiles(build(['index.html', file]), []), file).toThrow(/further pages/);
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

describe('the answer to an address', () => {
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
    ['/404', { status: 200, file: '/404.html' }],
    ['/404.html', { status: 307, location: '/404' }],
    ['/404/', { status: 307, location: '/404' }],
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
    [undefined, missing],
  ])('M00-05c to %s is the one Cloudflare gives', (pathname, answer) => {
    expect(answerFor(pathname, ['/project/*'], files)).toEqual(answer);
  });

  it('M00-05c without a page for missing files the answer is empty', () => {
    const [onlyPage, none] = [new Set(['/index.html']), { status: 404, file: undefined }];
    for (const pathname of ['/404', '/404.html', '/project/x', '/index.html/', undefined]) {
      expect(answerFor(pathname, [], onlyPage), pathname).toEqual(none);
    }
  });
});
