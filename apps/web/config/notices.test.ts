import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import loroCrates from '@scholion/core/loro-crates.json' with { type: 'json' };
import tailwindcss from '@tailwindcss/vite';
import { build, type PluginOption } from 'vite';
import { notices, NOTICES_FILE, packageFolder, thirdPartyNotices } from './notices.ts';

let folder = '';

beforeEach(() => {
  folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'scholion-notices-')));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

function write(file: string, content: string | Uint8Array): string {
  const target = path.join(folder, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
  return target;
}

/** Puts an npm package into `node_modules`; returns the path of one of its files. */
function addPackage(
  name: string,
  version: string,
  files: Record<string, string | Uint8Array>,
): string {
  const root = `node_modules/${name}`;
  for (const [file, content] of Object.entries(files)) write(`${root}/${file}`, content);
  return write(`${root}/package.json`, JSON.stringify({ name, version, license: 'MIT' }));
}

describe('the third-party notices', () => {
  it('M00-05b finds the package of a file, in pnpm’s store too', () => {
    expect(packageFolder('/r/packages/ui/node_modules/@a/b/files/x.woff2')).toBe(
      '/r/packages/ui/node_modules/@a/b',
    );
    expect(packageFolder('/r/node_modules/.pnpm/c@1.0.0/node_modules/c/dist/i.js')).toBe(
      '/r/node_modules/.pnpm/c@1.0.0/node_modules/c',
    );
    expect(packageFolder('C:\\r\\node_modules\\c\\i.js')).toBe('C:\\r\\node_modules\\c');
    expect(packageFolder('/r/packages/ui/src/index.ts')).toBeUndefined();
  });

  it('M00-05b name each package once with every licence text, in alphabetical order', () => {
    const zeta = addPackage('zeta', '2.0.0', { 'LICENSE.md': 'Zeta text' });
    const alpha = addPackage('@scope/alpha', '1.0.0', { NOTICE: 'More', LICENCE: 'Alpha' });
    const again = addPackage('zeta/node_modules/zeta', '2.0.0', {});
    writeFileSync(again, JSON.stringify({ name: 'zeta', version: '2.0.0', license: 'MIT' }));
    write('node_modules/zeta/node_modules/zeta/LICENSE.md', 'Zeta text');

    expect(thirdPartyNotices([zeta, alpha, again, path.join(folder, 'src/own.ts')])).toBe(
      [
        '@scope/alpha 1.0.0 (MIT)\n========================\n\nAlpha\n\nMore\n',
        'zeta 2.0.0 (MIT)\n================\n\nZeta text\n',
      ].join('\n\n'),
    );
    expect(thirdPartyNotices([path.join(folder, 'src/own.ts')])).toBe('');
  });

  it('M00-05b a package without a licence text stops the build', () => {
    const silent = addPackage('silent', '3.0.0', {});
    expect(() => thirdPartyNotices([silent])).toThrow('silent@3.0.0 is in the build but brings no');
  });

  it('M00-05b an update of a font stops the build until its copyright line is compared', () => {
    const name = '@fontsource-variable/source-serif-4';
    const updated = addPackage(name, '99.0.0', { LICENSE: 'Google Inc.' });
    expect(() => thirdPartyNotices([updated])).toThrow(`${name} is now 99.0.0`);
  });
});

describe('a production build', () => {
  it('M01-01 Loro brings the notices of the Rust libraries compiled into it, for its exact version', () => {
    const { version } = loroCrates;
    const text = thirdPartyNotices([addPackage('loro-crdt', version, { LICENSE: 'Text of Loro' })]);
    expect(text).toMatch(/^loro-crdt [\d.]+ \(MIT\)\n=+\n\nText of Loro\n\nIn loro-crdt: /);
    for (const { name, licence } of loroCrates.crates) {
      expect(text).toContain(`In loro-crdt: ${name} `);
      expect(text).toContain(`(${licence})`);
    }
    expect(text).toContain('https://crates.io/crates/imbl/');
    const updated = addPackage('loro-crdt', '99.0.0', { LICENSE: 'Text of Loro' });
    expect(() => thirdPartyNotices([updated])).toThrow('run `pnpm licenses:loro`');
  });

  /** The notices of a build of `page.ts` and `page.css` in the temporary folder. */
  async function buildNotices(...before: PluginOption[]): Promise<string> {
    write(
      'index.html',
      '<link rel="stylesheet" href="/page.css"><script type="module" src="/page.ts"></script>',
    );
    const result = await build({
      root: folder,
      configFile: false,
      logLevel: 'silent',
      plugins: [...before, notices()],
      build: { write: false, assetsInlineLimit: 0 },
    });
    if (!('output' in result)) throw new Error('expected one build');
    const file = result.output.find(({ fileName }) => fileName === NOTICES_FILE);
    return file?.type === 'asset' ? String(file.source) : '';
  }

  const titles = (text: string): string[] =>
    [...text.matchAll(/^(\S+) \S+ \(MIT\)\n=+$/gm)].map(([, name]) => name ?? '');

  it('M00-05b lists packages of the page, of workers, of stylesheets and of their files', async () => {
    const script = (name: string) => ({
      LICENSE: name,
      'index.js': `export const name = '${name}';`,
    });
    addPackage('in-page', '1.0.0', script('in-page'));
    addPackage('in-worker', '1.0.0', script('in-worker'));
    addPackage('in-query-worker', '1.0.0', script('in-query-worker'));
    addPackage('wasm-in-worker', '1.0.0', { LICENSE: 'w', 'module.wasm': Uint8Array.of(0, 97) });
    addPackage('in-css', '1.0.0', { LICENSE: 'c', 'index.css': 'b { color: red; }' });
    addPackage('font-in-css', '1.0.0', { LICENSE: 'f', 'font.woff2': 'font' });
    addPackage('not-used', '1.0.0', script('not-used'));
    write('worker.ts', "import { name } from 'in-worker/index.js'; postMessage(name);");
    write(
      'query.ts',
      "import { name } from 'in-query-worker/index.js'; import url from 'wasm-in-worker/module.wasm?url'; postMessage(name + url);",
    );
    write(
      'page.ts',
      "import { name } from 'in-page/index.js'; import Query from './query.ts?worker'; console.log(name, new Query(), new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));",
    );
    write(
      'page.css',
      "@import 'in-css/index.css'; @font-face { font-family: F; src: url('./node_modules/font-in-css/font.woff2'); }",
    );

    expect(titles(await buildNotices())).toEqual([
      'font-in-css',
      'in-css',
      'in-page',
      'in-query-worker',
      'in-worker',
      // Vite's own few lines that load modules ahead of time.
      'vite',
      'wasm-in-worker',
    ]);
  });

  it('M00-05a lists packages whose stylesheets Tailwind has put into the page', async () => {
    addPackage('in-css', '1.0.0', { LICENSE: 'c', 'index.css': 'b { color: red; }' });
    addPackage('in-in-css', '1.0.0', { LICENSE: 'd', 'index.css': 'i { color: red; }' });
    write('page.ts', 'export {};');
    write('own.css', "@import 'in-in-css/index.css';");
    write('page.css', "@import 'in-css/index.css' layer(base); @import './own.css';");
    expect(titles(await buildNotices(tailwindcss()))).toEqual(['in-css', 'in-in-css', 'vite']);

    addPackage('silent', '1.0.0', { 'index.css': 'u { color: red; }' });
    write('own.css', "@import 'silent/index.css';");
    await expect(buildNotices(tailwindcss())).rejects.toThrow('silent@1.0.0 is in the build but');
  });

  it.each(['inline', 'url', 'inline&more'])(
    'M00-05a lists packages of a stylesheet that a module imports with ?%s',
    async (query) => {
      addPackage('in-css', '1.0.0', { LICENSE: 'c', 'index.css': 'b { color: red; }' });
      write('page.css', '');
      write('print.css', "@import 'in-css/index.css';");
      write('page.ts', `import print from './print.css?${query}'; document.title = print;`);
      expect(titles(await buildNotices(tailwindcss()))).toEqual(['in-css', 'vite']);
    },
  );

  it.each(['@plugin', '@config'])(
    'M00-05a stops at %s, whose styles Tailwind brings in without a trace',
    async (rule) => {
      write('page.ts', 'export {};');
      write('own.css', `${rule} './typography.js';`);
      write('page.css', "@import './own.css';");
      await expect(buildNotices(tailwindcss())).rejects.toThrow(`${rule} brings styles that`);
    },
  );

  it('M00-05b stops when a package of a worker or a stylesheet brings no licence', async () => {
    addPackage('silent', '1.0.0', {
      'index.js': "export const name = 'silent';",
      'index.css': 'b { color: red; }',
    });
    write('worker.ts', "import { name } from 'silent/index.js'; postMessage(name);");
    write(
      'page.ts',
      "new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }).terminate();",
    );
    write('page.css', '');
    await expect(buildNotices()).rejects.toThrow('silent@1.0.0 is in the build but brings no');

    write('page.ts', 'export {};');
    write('page.css', "@import 'silent/index.css';");
    await expect(buildNotices()).rejects.toThrow('silent@1.0.0 is in the build but brings no');
  });
});
