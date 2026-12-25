import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ariaLanguages, ariaTextLanguage } from './aria-languages.ts';

describe('the texts of React Aria', () => {
  it('M00-05a are recognised by their path, in pnpm’s store and on Windows too', () => {
    const store = '/r/node_modules/.pnpm/react-aria@3.54.0_react@19/node_modules';
    expect(ariaTextLanguage(`${store}/react-aria/dist/private/intl/menu/de-DE.mjs`)).toBe('de');
    expect(ariaTextLanguage(`${store}/react-aria-components/dist/private/intl/ar-AE.mjs`)).toBe(
      'ar',
    );
    expect(
      ariaTextLanguage('C:\\r\\node_modules\\react-stately\\dist\\private\\intl\\form\\zh-CN.js'),
    ).toBe('zh');
    for (const other of [
      `${store}/react-aria/dist/private/intl/menu/index.mjs`,
      `${store}/react-aria/dist/private/i18n/useMessageFormatter.mjs`,
      `${store}/other/dist/private/intl/menu/de-DE.mjs`,
      '/r/apps/web/src/intl/fr-FR.mjs',
    ]) {
      expect(ariaTextLanguage(other), other).toBeUndefined();
    }
  });
});

describe('a production build', () => {
  // Inside the package, from where React Aria resolves; node_modules/ is in no list of files.
  const here = fileURLToPath(new URL('../node_modules/', import.meta.url));
  let folder = '';
  beforeEach(() => {
    folder = realpathSync(mkdtempSync(path.join(here, '.scholion-aria-')));
  });
  afterEach(() => {
    rmSync(folder, { recursive: true });
  });

  async function bundle(plugins: ReturnType<typeof ariaLanguages>[]): Promise<string> {
    const entry = path.join(folder, 'page.js');
    writeFileSync(entry, "export { Popover } from 'react-aria-components';");
    const result = await build({
      root: folder,
      configFile: false,
      logLevel: 'silent',
      plugins,
      build: {
        write: false,
        minify: false,
        lib: { entry, formats: ['es'] },
        rolldownOptions: { external: /^react(?:-dom)?(?:\/|$)/ },
      },
    });
    const output = Array.isArray(result) ? result.flatMap((each) => each.output) : [];
    if (output.length === 0) throw new Error('expected a build of a library');
    return output.map((file) => (file.type === 'chunk' ? file.code : '')).join('\n');
  }

  it('M00-05a keeps React Aria’s texts in the languages of the app and drops the others', async () => {
    const plain = (code: string): string => code.replaceAll('\\xdf', 'ß');
    const all = plain(await bundle([]));
    const ours = plain(await bundle([ariaLanguages()]));
    // “Dismiss”, which a screen reader reads at the end of an open list.
    for (const [text, kept] of [
      ['Dismiss', true],
      ['Schließen', true],
      ['Rejeter', false],
      ['Descartar', false],
    ] as const) {
      expect(all, text).toContain(text);
      expect(ours.includes(text), text).toBe(kept);
    }
    // Without the texts of a language React Aria takes English; it must not find an empty object.
    expect(ours).not.toMatch(/["']fr-FR["']: \{/);
  });

  it('M00-05a keeps them for a language that the app has in one region only', async () => {
    const ours = await bundle([ariaLanguages(['en', 'pt-BR', 'zh-Hant'])]);
    for (const [text, kept] of [
      ['Descartar', true],
      ['Schlie', false],
      ['Rejeter', false],
    ] as const) {
      expect(ours.includes(text), text).toBe(kept);
    }
    // “Dismiss” in traditional Chinese, however the bundler writes it.
    expect(ours).toMatch(/關閉|\\u\{?95dc\}?\\u\{?9589\}?/i);
  });
});
