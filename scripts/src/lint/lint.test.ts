import { globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ESLint, type Linter } from 'eslint';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../workspace.ts';
import { createLintConfig } from './config.ts';
import { importEndingProblem } from './import-extension.ts';

// A small project in a temporary folder, linted once with the real rules. Each file holds one
// kind of violation, so every test can check its guard without starting ESLint again.
const FIXTURES: Readonly<Record<string, string>> = {
  'packages/core/src/clock.ts': [
    'export const stamp = Date.now();',
    'export const { now } = Date;',
    'export const created = new Date();',
    'export const epoch = new Date(0);',
    'export const text = Date();',
    'export const roll = Math.random();',
    'export const tick = performance.now();',
    'export const id = crypto.randomUUID();',
    'export const bytes = crypto.getRandomValues(new Uint8Array(1));',
    'export const hidden = globalThis.Date.now();',
    'export const hiddenRoll = globalThis.Math.random();',
  ].join('\n'),
  'packages/core/src/clock.test.ts': [
    'declare const it: { only: (name: string, run: () => void) => void };',
    "it.only('keeps the seed', () => undefined);",
    'export const created = new Date();',
  ].join('\n'),
  'packages/vault/src/clock.ts': [
    'export const stamp = Date.now();',
    'export const created = new Date();',
    'export const roll = Math.random();',
  ].join('\n'),
  'packages/ui/src/target.ts': 'export const target = 1;',
  'packages/ui/src/imports.ts': [
    "import { target } from './target';",
    "import { target as again } from './target.js';",
    "import { target as same } from './target.ts';",
    "import './style.css';",
    "import icon from './icon.svg?url';",
    "export * from '../src/target';",
    "export type Target = typeof import('./target');",
    'export const all = [target, again, same, icon];',
    "export const later = import('./target');",
    "export { target as named } from './target';",
  ].join('\n'),
  'packages/ui/src/aria.ts': [
    "export { Link } from 'react-aria-components/Link';",
    "export { RouterProvider } from 'react-aria-components';",
    "export { Button } from 'react-aria-components';",
    "export * from 'react-aria-components';",
  ].join('\n'),
  'packages/ui/src/ts-ignore.ts': ['// @ts-ignore', 'export const value = 1;'].join('\n'),
  'packages/ui/src/ts-expect-error.ts': [
    '// @ts-expect-error',
    "export const value: number = 'text';",
    '// @ts-expect-error -- this fixture assigns the wrong type on purpose',
    "export const other: number = 'text';",
  ].join('\n'),
  'packages/ui/src/any.ts': 'export const value: any = 1;',
  'packages/ui/src/disable.ts': [
    'export function first(values: string[]): string {',
    '  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion',
    '  return values[0]!;',
    '}',
    'export function second(values: string[]): string {',
    '  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- the caller passes two values',
    '  return values[1]!;',
    '}',
  ].join('\n'),
  'packages/ui/src/non-null.ts': [
    'export function first(values: string[]): string {',
    '  return values[0]!;',
    '}',
  ].join('\n'),
  'packages/ui/src/promise.ts': [
    'async function save(): Promise<void> {',
    '  await Promise.resolve();',
    '}',
    'export function run(): void {',
    '  save();',
    '}',
  ].join('\n'),
  'packages/ui/src/eval.ts': [
    "export const a: unknown = eval('1');",
    "export const b = new Function('return 1');",
  ].join('\n'),
  'packages/ui/src/unchecked-html.tsx': [
    'declare const text: string;',
    'declare const box: HTMLElement;',
    'declare const frame: HTMLIFrameElement;',
    'declare const stream: { write: (chunk: string) => void };',
    'export const Shown = () => <p dangerouslySetInnerHTML={{ __html: text }} />;',
    'export const Framed = () => <iframe title="f" srcDoc={text} />;',
    "export const handedOn = { 'dangerouslySetInnerHTML': { __html: text } };",
    'Object.assign(box, { innerHTML: text });',
    'box.innerHTML = text;',
    "box['innerHTML'] += text;",
    '(box as HTMLElement).outerHTML = text;',
    'frame.srcdoc = text;',
    "frame.setAttribute('srcDoc', text);",
    "frame.setAttributeNS(null, 'srcdoc', text);",
    "box.insertAdjacentHTML('beforeend', text);",
    "box?.insertAdjacentHTML('beforeend', text);",
    'document.write(text);',
    'frame.contentDocument!.writeln(text);',
    'document.createRange().createContextualFragment(text);',
    '(box as unknown as { setHTMLUnsafe: (html: string) => void }).setHTMLUnsafe(text);',
    "box.append(...new DOMParser().parseFromString(text, 'text/html').body.childNodes);",
    '// Harmless: reading, other kinds of `write`, other attributes.',
    'export const { innerHTML } = box;',
    'export const same = box.innerHTML === text;',
    'stream.write(text);',
    "box.setAttribute('title', 'srcdoc');",
    'box.textContent = text;',
  ].join('\n'),
  'packages/ui/src/unchecked-html.test.ts': [
    "document.body.innerHTML = '';",
    "export const page = new DOMParser().parseFromString('<p>', 'text/html');",
  ].join('\n'),
  'e2e/unchecked-html.spec.ts': "document.body.innerHTML = '';",
  'packages/ui/src/switched-off.ts': [
    '// eslint-disable-next-line no-eval -- the parser needs it',
    "export const a: unknown = eval('1');",
    '/* eslint no-new-func: "off" -- generated code */',
    'export const b = 1;',
  ].join('\n'),
  'apps/web/src/image.tsx': 'export const Logo = () => <img src="logo.png" />;',
  'apps/web/src/hooks.tsx': [
    'declare function useState(initial: number): [number, (next: number) => void];',
    'export function Counter({ show }: { show: boolean }) {',
    '  if (show) {',
    '    const [count] = useState(0);',
    '    return <output>{count}</output>;',
    '  }',
    '  return null;',
    '}',
  ].join('\n'),
  'apps/web/src/message.ts': [
    'declare function t(strings: TemplateStringsArray): string;',
    'export const greeting = t`Hello`;',
  ].join('\n'),
  'apps/web/src/text.tsx': [
    "type Tone = 'Quiet' | 'Loud';",
    'declare function Trans(props: { children: string }): null;',
    'declare function Card(props: { tone: Tone; title: string }): null;',
    'export const Page = () => (',
    '  <main className="Page Wide" id="page">',
    '    <h1>Projects</h1>',
    '    <p><Trans>Nothing here yet</Trans></p>',
    '    <img src="logo.svg" alt="Our logo" />',
    '    <Card tone="Quiet" title="New project" />',
    "    {'12 %'}",
    '  </main>',
    ');',
  ].join('\n'),
  'packages/ui/src/text.ts': [
    "export const label = 'Save';",
    "export const hint = 'press a key';",
    "export const key = 'save-as';",
    'export function check(count: number): void {',
    "  if (count < 0) throw new RangeError('The count is negative');",
    '}',
  ].join('\n'),
  'packages/ui/src/testing/text.ts': "export const label = 'Save the file';",
  'packages/ui/src/text.test.ts': "export const label = 'Save the file';",
  'packages/crypto/src/text.ts': "export const algorithm = 'AES-GCM';",
  'packages/i18n/src/locales.ts': "export const name = 'Deutsch';",
  'apps/web/config/text.ts': "export const label = 'Save the file';",
  'spikes/lab/src/text.tsx': 'export const Title = () => <h1>Spike lab</h1>;',
  'apps/web/src/focus.test.ts': [
    'declare const describe: { skip: (name: string, run: () => void) => void };',
    'declare const test: {',
    '  describe: { only: (name: string, run: () => void) => void };',
    '  fixme: (name: string, run: () => void) => void;',
    '};',
    "describe.skip('later', () => undefined);",
    "test.describe.only('now', () => undefined);",
    "test.fixme('broken', () => undefined);",
  ].join('\n'),
  'e2e/open.spec.ts': [
    "import { expect, test } from '@playwright/test';",
    "import type { Page } from '@playwright/test';",
    'export const check = (page: Page) => [expect, test, page];',
  ].join('\n'),
  'e2e/support/test.ts': [
    "import { expect, test as base } from '@playwright/test';",
    'export const test = base;',
    'export { expect };',
  ].join('\n'),
  'e2e/deployment/test.ts': [
    "import { expect, test as base } from '@playwright/test';",
    'export const test = base;',
    'export { expect };',
  ].join('\n'),
  'e2e/deployment/headers.spec.ts': [
    "import { expect, test } from '@playwright/test';",
    'export const check = () => [expect, test];',
  ].join('\n'),
  'e2e/lighthouse/run.ts': [
    "import { chromium, request, test } from '@playwright/test';",
    'export const browser = [chromium.executablePath(), request, test];',
  ].join('\n'),
  'e2e/lighthouse/budget.ts': [
    "import { chromium } from '@playwright/test';",
    'export const browser = chromium;',
  ].join('\n'),
  'e2e/support/helper.ts': [
    "import { chromium, devices, expect, test } from '@playwright/test';",
    "import playwright from '@playwright/test';",
    "import type { Page } from '@playwright/test';",
    'export const all = (page: Page) => [chromium, devices, expect, test, playwright, page];',
  ].join('\n'),
  'packages/crypto/src/argon2id.ts': [
    "import { argon2id } from 'hash-wasm';",
    "import { pbkdf2 } from 'hash-wasm';",
    "import * as everything from 'hash-wasm';",
    "import { sha256 } from 'hash-wasm/dist/index.esm.js';",
    "import text from 'hash-wasm/dist/index.esm.js?raw';",
    "export const later = () => import('hash-wasm');",
    'export const used = [argon2id, pbkdf2, everything, sha256, text];',
    'export const template = () => import(`hash-wasm`);',
    'export const named = (name: string) => import(name);',
  ].join('\n'),
  'packages/crypto/src/argon2id.test.ts': [
    "import { it } from 'vitest';",
    "it.only('one', () => import('hash-wasm'));",
  ].join('\n'),
  'apps/mcp/src/log.ts': ["console.log('started');", "console.error('failed');"].join('\n'),
  'scripts/src/log.ts': "console.log('report');",
};

const TSCONFIG = {
  extends: path.join(REPO_ROOT, 'tsconfig.base.json'),
  compilerOptions: { jsx: 'react-jsx' },
  include: ['**/*.ts', '**/*.tsx'],
};

let root = '';
const results = new Map<string, Linter.LintMessage[]>();

beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'scholion-lint-'));
  writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify(TSCONFIG));
  for (const [file, text] of Object.entries(FIXTURES)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), `${text}\n`);
  }
  const eslint = new ESLint({
    cwd: root,
    overrideConfigFile: true,
    overrideConfig: createLintConfig(root),
  });
  for (const result of await eslint.lintFiles(Object.keys(FIXTURES))) {
    results.set(path.relative(root, result.filePath).split(path.sep).join('/'), result.messages);
  }
}, 60_000);

afterAll(() => {
  if (root !== '') rmSync(root, { recursive: true, force: true });
});

/** `line:rule` for every message of `rule` (or of every rule) in a fixture file. */
function reported(file: string, rule?: string): string[] {
  const messages = results.get(file);
  if (messages === undefined) throw new Error(`${file} was not linted`);
  return messages
    .filter((message) => rule === undefined || message.ruleId === rule)
    .map((message) => `${String(message.line)}:${message.ruleId ?? message.message}`);
}

describe('the guards of packages/core', () => {
  it('M00-03a rejects Date.now in core', () => {
    expect(reported('packages/core/src/clock.ts', 'no-restricted-properties')).toEqual([
      '1:no-restricted-properties',
      '2:no-restricted-properties',
      '6:no-restricted-properties',
      '7:no-restricted-properties',
      '8:no-restricted-properties',
      '9:no-restricted-properties',
      '10:no-restricted-properties',
      '11:no-restricted-properties',
    ]);
  });

  it('M00-03a rejects reading the current date in core', () => {
    expect(reported('packages/core/src/clock.ts', 'no-restricted-syntax')).toEqual([
      '3:no-restricted-syntax',
      '5:no-restricted-syntax',
    ]);
  });

  it('M00-03a keeps the core guards in the tests of core', () => {
    expect(reported('packages/core/src/clock.test.ts', 'no-restricted-syntax')).toEqual([
      '2:no-restricted-syntax',
      '3:no-restricted-syntax',
    ]);
  });

  it('M00-03a allows the clock and randomness outside core', () => {
    expect(reported('packages/vault/src/clock.ts')).toEqual([]);
  });
});

describe('the guard against unlocalized strings', () => {
  const RULE = 'lingui/no-unlocalized-strings';

  it('I18N-01 rejects text in elements, attributes and constants that no macro marks', () => {
    expect(reported('apps/web/src/text.tsx', RULE)).toEqual([
      `6:${RULE}`,
      `8:${RULE}`,
      `9:${RULE}`,
    ]);
    expect(reported('packages/ui/src/text.ts')).toEqual([`1:${RULE}`, `2:${RULE}`]);
  });

  it('I18N-01 leaves out what no user reads: spikes, tests, build files, crypto, language data', () => {
    for (const file of [
      'spikes/lab/src/text.tsx',
      'packages/ui/src/testing/text.ts',
      'packages/ui/src/text.test.ts',
      'apps/web/config/text.ts',
      'packages/crypto/src/text.ts',
      'packages/i18n/src/locales.ts',
    ]) {
      expect(reported(file, RULE), file).toEqual([]);
    }
  });
});

describe('the encryption guard', () => {
  it('M00-09c takes nothing but argon2id from hash-wasm', () => {
    const rule = '@typescript-eslint/no-restricted-imports';
    expect(reported('packages/crypto/src/argon2id.ts', rule)).toEqual([
      `2:${rule}`,
      `3:${rule}`,
      `4:${rule}`,
    ]);
    expect(reported('packages/crypto/src/argon2id.ts', 'no-restricted-syntax')).toEqual([
      '6:no-restricted-syntax',
      '8:no-restricted-syntax',
      '9:no-restricted-syntax',
    ]);
  });

  it('M00-09c keeps the encryption guard and the test guards in the tests of crypto', () => {
    expect(reported('packages/crypto/src/argon2id.test.ts', 'no-restricted-syntax')).toEqual([
      '2:no-restricted-syntax',
      '2:no-restricted-syntax',
    ]);
  });
});

describe('the guard of React Aria imports', () => {
  it('M00-05d takes each component from its own entry point, not from the whole package', () => {
    const rule = '@typescript-eslint/no-restricted-imports';
    expect(reported('packages/ui/src/aria.ts', rule)).toEqual([`3:${rule}`, `4:${rule}`]);
  });
});

describe('the TypeScript guards', () => {
  it('M00-03a rejects a relative import without its .ts ending', () => {
    expect(reported('packages/ui/src/imports.ts', 'scholion/import-extension')).toEqual([
      '1:scholion/import-extension',
      '2:scholion/import-extension',
      '6:scholion/import-extension',
      '7:scholion/import-extension',
      '9:scholion/import-extension',
      '10:scholion/import-extension',
    ]);
  });

  it('M00-03a classifies import endings', () => {
    expect(importEndingProblem('./a')).toBe('missingEnding');
    expect(importEndingProblem('..')).toBe('missingEnding');
    expect(importEndingProblem('./tokens.generated')).toBe('missingEnding');
    expect(importEndingProblem('./a.js')).toBe('scriptEnding');
    expect(importEndingProblem('./a.mjs?raw')).toBe('scriptEnding');
    expect(importEndingProblem('./a.ts')).toBeUndefined();
    expect(importEndingProblem('../ui/Button.tsx')).toBeUndefined();
    expect(importEndingProblem('./worker.ts?worker')).toBeUndefined();
    expect(importEndingProblem('./font.woff2?url')).toBeUndefined();
    expect(importEndingProblem('../../aes-gcm/index.html?raw')).toBeUndefined();
    expect(importEndingProblem('@scholion/core')).toBeUndefined();
    expect(importEndingProblem('node:fs')).toBeUndefined();
  });

  it('M00-03a rejects @ts-ignore', () => {
    expect(reported('packages/ui/src/ts-ignore.ts')).toEqual([
      '1:@typescript-eslint/ban-ts-comment',
    ]);
  });

  it('M00-03a rejects @ts-expect-error without a reason', () => {
    expect(reported('packages/ui/src/ts-expect-error.ts')).toEqual([
      '1:@typescript-eslint/ban-ts-comment',
    ]);
  });

  it('M00-03a rejects an explicit any', () => {
    expect(reported('packages/ui/src/any.ts')).toEqual(['1:@typescript-eslint/no-explicit-any']);
  });

  it('M00-03a rejects a non-null assertion', () => {
    expect(reported('packages/ui/src/non-null.ts')).toEqual([
      '2:@typescript-eslint/no-non-null-assertion',
    ]);
  });

  it('M00-03a rejects a disabled rule without a reason', () => {
    expect(reported('packages/ui/src/disable.ts')).toEqual([
      '2:@eslint-community/eslint-comments/require-description',
    ]);
  });

  it('M00-03a lints with type information: rejects a floating promise', () => {
    expect(reported('packages/ui/src/promise.ts')).toEqual([
      '5:@typescript-eslint/no-floating-promises',
    ]);
  });

  it('M00-03a rejects eval and new Function', () => {
    expect(reported('packages/ui/src/eval.ts', 'no-eval')).toEqual(['1:no-eval']);
    expect(reported('packages/ui/src/eval.ts', 'no-new-func')).toEqual(['2:no-new-func']);
  });

  it('M00-06 rejects every way to turn text into HTML unchecked, and nothing harmless', () => {
    const rule = 'scholion/unchecked-html';
    expect(reported('packages/ui/src/unchecked-html.tsx', rule)).toEqual(
      Array.from({ length: 17 }, (_, index) => `${String(index + 5)}:${rule}`),
    );
  });

  it('M00-06 rejects unchecked HTML in tests too, which may only read it', () => {
    const rule = 'scholion/unchecked-html';
    for (const file of ['packages/ui/src/unchecked-html.test.ts', 'e2e/unchecked-html.spec.ts']) {
      expect(reported(file, rule), file).toEqual([`1:${rule}`]);
    }
  });

  it('M00-03a rejects switching off a guard that has no exception', () => {
    expect(reported('packages/ui/src/switched-off.ts')).toEqual([
      '1:@eslint-community/eslint-comments/no-restricted-disable',
      '3:@eslint-community/eslint-comments/no-use',
    ]);
  });
});

describe('the React, accessibility and localization guards', () => {
  it('M00-03a jsx-a11y reports an image without alt text under ESLint 10', () => {
    expect(reported('apps/web/src/image.tsx', 'jsx-a11y/alt-text')).toEqual([
      '1:jsx-a11y/alt-text',
    ]);
  });

  it('M00-03a react-hooks reports a conditional hook', () => {
    expect(reported('apps/web/src/hooks.tsx', 'react-hooks/rules-of-hooks')).toEqual([
      '4:react-hooks/rules-of-hooks',
    ]);
  });

  it('M00-03a lingui reports a message outside a function', () => {
    expect(reported('apps/web/src/message.ts', 'lingui/t-call-in-function')).toEqual([
      '2:lingui/t-call-in-function',
    ]);
  });
});

describe('the guards of tests and output', () => {
  it('M00-03a rejects .only, .skip and .fixme in tests', () => {
    expect(reported('apps/web/src/focus.test.ts', 'no-restricted-syntax')).toEqual([
      '6:no-restricted-syntax',
      '7:no-restricted-syntax',
      '8:no-restricted-syntax',
    ]);
  });

  it('M00-13a, M00-15d e2e code takes test from the guarded support/test.ts, never from Playwright', () => {
    const rule = '@typescript-eslint/no-restricted-imports';
    expect(reported('e2e/open.spec.ts', rule)).toEqual([`1:${rule}`]);
    // test, chromium and the default export; devices, expect and types stay allowed.
    expect(reported('e2e/support/helper.ts', rule)).toEqual([
      `1:${rule}`,
      `1:${rule}`,
      `2:${rule}`,
    ]);
    expect(reported('e2e/support/test.ts', rule)).toEqual([]);
    // The deployment test's own test file, which reaches one deployment instead (M00-15c); its
    // specs still take test from it.
    expect(reported('e2e/deployment/test.ts', rule)).toEqual([]);
    expect(reported('e2e/deployment/headers.spec.ts', rule)).toEqual([`1:${rule}`]);
    // The Lighthouse run may take `chromium` for the path of its browser (M00-15d), but not
    // `request` or `test`; the rest of its folder not even `chromium`.
    expect(reported('e2e/lighthouse/run.ts', rule)).toEqual([`1:${rule}`, `1:${rule}`]);
    expect(reported('e2e/lighthouse/budget.ts', rule)).toEqual([`1:${rule}`]);
  });

  it('M00-03a rejects console.log in apps and packages, not in scripts', () => {
    expect(reported('apps/mcp/src/log.ts')).toEqual(['1:no-console']);
    expect(reported('scripts/src/log.ts')).toEqual([]);
  });
});

describe('the configuration of this repository', () => {
  const eslint = new ESLint({ cwd: REPO_ROOT });

  it('M00-03a applies the core guards to packages/core and ignores docs and fixtures', async () => {
    const config: unknown = await eslint.calculateConfigForFile('packages/core/src/index.ts');
    const rules = (config as { rules?: Record<string, unknown> }).rules ?? {};
    expect(rules['scholion/import-extension']).toEqual([2]);
    // The severity followed by five reads of clock and randomness and four ways around them.
    expect(rules['no-restricted-properties']).toHaveLength(10);
    expect(await eslint.isPathIgnored('docs/example.ts')).toBe(true);
    expect(await eslint.isPathIgnored('fixtures/samples/example.ts')).toBe(true);
  });

  // The rule that refuses to switch off a guard is a rule itself: a comment that names it as well
  // silences both. Every such comment has to write this name.
  it('M00-06 no source names the rules that watch over the comments', () => {
    const sources = globSync(['{apps,packages,spikes,e2e,scripts}/**/*.{ts,tsx}'], {
      cwd: REPO_ROOT,
      exclude: ['**/node_modules/**', '**/dist/**', '**/__screenshots__/**', 'scripts/src/lint/**'],
    });
    expect(sources.length).toBeGreaterThan(100);
    const naming = sources.filter((file) =>
      readFileSync(path.join(REPO_ROOT, file), 'utf8').includes('eslint-comments/'),
    );
    expect(naming).toEqual([]);
  });

  // ESLint looks for the config next to each file first, so a second config file in any folder
  // would replace every guard there without a single disable comment in the diff.
  it('M00-03a the root eslint.config.js is the only ESLint config', () => {
    const configs = globSync(['**/eslint.config.*', '**/.eslintrc*'], {
      cwd: REPO_ROOT,
      exclude: ['**/node_modules/**', '.git/**'],
    });
    expect(configs).toEqual(['eslint.config.js']);
  });

  // The rules cover `.ts` and `.tsx` only; other sources in the product, the spikes or the e2e tests
  // would pass without them.
  it('M00-03a apps, packages, spikes and e2e hold no sources that the rules would not see', () => {
    const scripts = globSync(['{apps,packages,spikes,e2e}/**/*.{js,jsx,mjs,cjs,mts,cts}'], {
      cwd: REPO_ROOT,
      exclude: [
        '**/node_modules/**',
        '**/dist/**',
        '**/coverage/**',
        '**/target/**',
        '**/test-results/**',
        '**/playwright-report/**',
      ],
    });
    expect(scripts).toEqual([]);
  });
});
