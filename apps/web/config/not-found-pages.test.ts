import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import { notFoundPages } from './not-found-pages.ts';

let dir = '';
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function buildWith(files: Record<string, string>, input: string): Promise<void> {
  dir = mkdtempSync(path.join(tmpdir(), 'scholion-not-found-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(dir, name), text);
  await build({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    plugins: [notFoundPages()],
    build: { rolldownOptions: { input: path.join(dir, input) } },
  });
}

describe('the answers for addresses without a file', () => {
  it('M00-05d a missing address gets the app’s page, a missing asset nothing', async () => {
    await buildWith(
      {
        'index.html': '<!doctype html><script type="module" src="/start.js"></script>',
        'start.js': 'document.title = "started";',
      },
      'index.html',
    );
    const read = (name: string): string => readFileSync(path.join(dir, 'dist', name), 'utf8');
    // With the script's final address, which is absolute, so that it loads below any path.
    expect(read('404.html')).toMatch(/src="\/assets\/index-[\w-]+\.js"/);
    expect(read('404.html')).toBe(read('index.html'));
    expect(read('assets/404.html')).toBe('');
  });

  it('M00-05d a build without the page fails', async () => {
    await expect(buildWith({ 'start.js': 'export {};' }, 'start.js')).rejects.toThrow(
      /no index\.html/,
    );
  });
});
