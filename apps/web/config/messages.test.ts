// A build with a message that is not ready in every language stops (I18N-05). Each case builds a tiny
// app in a temporary folder, with the plugins of the web app and the format of the real catalogs.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Rolldown } from 'vite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { messages } from './messages.ts';

const REAL_CONFIG = fileURLToPath(
  new URL('../../../packages/i18n/lingui.config.ts', import.meta.url),
);

let folder: string;
beforeAll(() => {
  // Vitest sets another value, with which a build keeps the English texts in the code.
  vi.stubEnv('NODE_ENV', 'production');
  folder = mkdtempSync(path.join(tmpdir(), 'scholion-messages-'));
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(folder, { recursive: true, force: true });
});

type Catalog = Readonly<Record<string, string>>;

const po = (catalog: Catalog): string =>
  [
    String.raw`msgid ""
msgstr ""
"Content-Type: text/plain; charset=utf-8\n"
`,
    ...Object.entries(catalog).map(([id, text]) => `msgid "${id}"\nmsgstr "${text}"\n`),
  ].join('\n');

/** The code of an app that says “Open {file}”, built with these catalogs. */
async function buildApp(catalogs: { en: Catalog; de: Catalog }): Promise<string> {
  const root = mkdtempSync(path.join(folder, 'app-'));
  const files = {
    'lingui.config.ts': [
      `import real from ${JSON.stringify(REAL_CONFIG)};`,
      'export default {',
      '  ...real,',
      `  rootDir: ${JSON.stringify(root)},`,
      // English in place of a missing translation must not hide that it is missing.
      "  fallbackLocales: { default: 'en' },",
      '  catalogs: [',
      "    { path: '<rootDir>/locales/{locale}/messages', include: ['<rootDir>/src/*.ts'] },",
      '  ],',
      '};',
    ].join('\n'),
    'src/index.ts': [
      "import { msg } from '@lingui/core/macro';",
      "import { messages } from '../locales/de/messages.po';",
      "export const shown = [((file: string) => msg`Open ${file}`)('a'), messages];",
    ].join('\n'),
    'locales/en/messages.po': po(catalogs.en),
    'locales/de/messages.po': po(catalogs.de),
  };
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
  }
  const output = await build({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [messages(path.join(root, 'lingui.config.ts'))],
    build: { write: false, lib: { entry: 'src/index.ts', formats: ['es'] } },
  });
  return (output as Rolldown.RolldownOutput[])[0]?.output[0].code ?? '';
}

const ENGLISH = { 'Open {file}': 'Open {file}' };

describe('the build', () => {
  it('I18N-05 compiles the German messages', async () => {
    const code = await buildApp({ en: ENGLISH, de: { 'Open {file}': '{file} öffnen' } });
    expect(code.replaceAll('\\', '')).toContain('[["file"]," öffnen"]');
    // Only its ID stays of a message in the code.
    expect(code).not.toContain('Open');
  });

  it('I18N-05 stops at a missing German message', async () => {
    await expect(buildApp({ en: ENGLISH, de: { 'Open {file}': '' } })).rejects.toThrow(
      /missing[\s\S]*Open \{file\}/i,
    );
  });

  it('I18N-05 stops at a German message that ICU cannot read', async () => {
    const broken = { 'Open {file}': '{file öffnen' };
    await expect(buildApp({ en: ENGLISH, de: broken })).rejects.toThrow(/compil/i);
  });

  it('I18N-05 stops at a message in the code that no catalog has', async () => {
    await expect(buildApp({ en: {}, de: {} })).rejects.toThrow(
      /pnpm i18n:extract[\s\S]*Open \{file\}/,
    );
  });

  it('I18N-05 stops at a message that only the English catalog has', async () => {
    await expect(buildApp({ en: ENGLISH, de: {} })).rejects.toThrow(/missing/i);
  });
});
