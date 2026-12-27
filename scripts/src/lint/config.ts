// The ESLint rules of the repository (docs/tech/architecture.md, AGENTS.md "Code conventions").
// `eslint.config.js` in the root applies them to the repository; the tests in this folder apply
// them to small fixture projects, so that each guard is proven to fail when it should.
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import { fixupPluginRules } from '@eslint/compat';
import js from '@eslint/js';
import type { Linter } from 'eslint';
import { defineConfig, globalIgnores } from 'eslint/config';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import lingui from 'eslint-plugin-lingui';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import { scholionPlugin } from './plugin.ts';

const TEST_FILES = ['**/*.test.ts', '**/*.test.tsx', 'e2e/**/*.ts'];

/** Files of apps and packages whose strings no user ever reads. */
const DEVELOPER_FILES = [
  '**/src/testing/**',
  // Pages below /dev/, which no build for the public contains.
  'apps/*/src/dev/**',
  'apps/*/config/**',
  '**/*.config.ts',
  '**/*.d.ts',
  'packages/test-utils/**',
  // Its strings name algorithms and say to developers what went wrong; the app words its results.
  'packages/crypto/**',
];

/** What languages are called and how they abbreviate: the same in every language of the interface. */
const LANGUAGE_DATA = [
  'packages/i18n/src/locales.ts',
  'packages/i18n/src/pseudo.ts',
  'packages/i18n/src/segmentation/**',
];

/**
 * Playwright exports that start tests, browsers or request contexts without the guards of
 * e2e/support/test.ts (docs/tech/quality.md#end-to-end-tests); only that file may import them.
 */
const UNGUARDED_PLAYWRIGHT = [
  'default',
  'test',
  '_baseTest',
  'chromium',
  'firefox',
  'webkit',
  'request',
];

const E2E_GUARDS =
  'Import test from e2e/support/test.ts, which adds the console and network guards (docs/tech/quality.md).';

/** The Lighthouse run of a deployment, which may import Playwright's `chromium` for its path. */
const LIGHTHOUSE_RUN = 'e2e/lighthouse/run.ts';

/** Forbids the given Playwright exports, which would run without the guards of e2e/support/test.ts. */
function restrictPlaywright(importNames: readonly string[]): Linter.RulesRecord {
  return {
    '@typescript-eslint/no-restricted-imports': [
      'error',
      {
        paths: [
          {
            name: '@playwright/test',
            importNames: [...importNames],
            message: E2E_GUARDS,
            allowTypeImports: true,
          },
        ],
      },
    ],
  };
}

const DETERMINISM =
  'packages/core is deterministic: take the clock or the random source as an argument (AGENTS.md, Code conventions).';

/** Reads of the global clock and randomness, which packages/core must receive as arguments. */
const CORE_PROPERTIES = [
  { object: 'Date', property: 'now', message: DETERMINISM },
  { object: 'Math', property: 'random', message: DETERMINISM },
  { object: 'performance', property: 'now', message: DETERMINISM },
  { object: 'crypto', property: 'getRandomValues', message: DETERMINISM },
  { object: 'crypto', property: 'randomUUID', message: DETERMINISM },
  ...['Date', 'Math', 'performance', 'crypto'].map((property) => ({
    object: 'globalThis',
    property,
    message: `Use ${property} directly, so that the determinism guards of packages/core see it.`,
  })),
];

const CORE_SYNTAX = [
  { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: DETERMINISM },
  // `Date()` without `new` returns the current time as a string.
  { selector: "CallExpression[callee.name='Date']", message: DETERMINISM },
];

const ONLY_ARGON2ID =
  'Only argon2id, by a static import from the package itself; everything else comes from Web Crypto (ADR-0012).';

/** `import('hash-wasm')`, whose result the import rule cannot follow, or a name it cannot read. */
const CRYPTO_SYNTAX = [
  { selector: 'ImportExpression[source.value=/^hash-wasm/]', message: ONLY_ARGON2ID },
  { selector: "ImportExpression[source.type!='Literal']", message: ONLY_ARGON2ID },
];

/**
 * Text that a person could read, outside Lingui's macros (I18N-01). A string counts as text when it
 * starts with a capital letter or contains a space; keys, IDs, paths and class names do not.
 */
const UNLOCALIZED_STRINGS = {
  // The rule compiles this without the `u` flag, so no \p{…}; the source language is English.
  ignore: [String.raw`^(?![A-Z])\S+$`],
  // Exceptions are bugs, seen by developers; what users read is a typed result with a message.
  // `classes` joins lists of class names (packages/ui).
  ignoreFunctions: ['*Error', 'console.*', 'classes'],
  ignoreNames: ['APP_NAME', 'className', 'd', 'viewBox'],
  // A value from a closed list in its type, such as `type: 'Backspace'`, is no text.
  useTsTypes: true,
};

const ONE_ARIA_COMPONENT =
  "Import each component from its own entry point ('react-aria-components/Button'): the whole package is over 1,300 files, which every test of the component would load (docs/tech/architecture.md).";

const FOCUSED = '`.only`, `.skip` and `.fixme` never reach a commit (.claude/rules/tests.md).';

/** `it.only`, `describe.skip`, `test.fixme`, `test.describe.only` … in Vitest and Playwright. */
const TEST_SYNTAX = [
  {
    selector:
      'MemberExpression[object.name=/^(it|test|describe|suite|bench)$/][property.name=/^(only|skip|fixme)$/]',
    message: FOCUSED,
  },
  {
    selector:
      'MemberExpression[object.property.name=/^(describe|concurrent|sequential|serial|parallel)$/][property.name=/^(only|skip|fixme)$/]',
    message: FOCUSED,
  },
];

/** Rules that no `eslint-disable` comment may switch off, whatever reason it gives. */
const UNSWITCHABLE_RULES = [
  'no-eval',
  'no-new-func',
  'no-implied-eval',
  '@typescript-eslint/no-implied-eval',
  'no-restricted-properties',
  'no-restricted-syntax',
  'scholion/*',
  '@eslint-community/eslint-comments/*',
];

/**
 * The flat config for a repository rooted at `root`. Packages run `eslint .` and ESLint finds the
 * root `eslint.config.js` by looking upwards; `--config` is not used, because it would resolve the
 * `files` patterns against the package folder and silently drop the guards of `packages/core`.
 * A test keeps this the only ESLint config in the repository.
 */
export function createLintConfig(root: string): Linter.Config[] {
  return defineConfig(
    globalIgnores([
      '**/dist/',
      '**/coverage/',
      '**/.turbo/',
      '**/test-results/',
      '**/playwright-report/',
      '**/blob-report/',
      'docs/',
      'fixtures/',
      '.claude/',
      'apps/desktop/src-tauri/target/',
    ]),
    {
      linterOptions: {
        reportUnusedDisableDirectives: 'error',
        reportUnusedInlineConfigs: 'error',
      },
    },
    {
      files: ['**/*.ts', '**/*.tsx'],
      extends: [
        js.configs.recommended,
        tseslint.configs.strictTypeChecked,
        tseslint.configs.stylisticTypeChecked,
        comments.recommended,
        reactHooks.configs.flat.recommended,
        lingui.configs['flat/recommended'],
      ],
      languageOptions: {
        parserOptions: { projectService: true, tsconfigRootDir: root },
      },
      plugins: { scholion: scholionPlugin },
      rules: {
        // Every disabled rule states its reason (AGENTS.md, Code conventions).
        '@eslint-community/eslint-comments/require-description': 'error',
        // These guards have no legitimate exception, so no reason can switch them off.
        '@eslint-community/eslint-comments/no-restricted-disable': ['error', ...UNSWITCHABLE_RULES],
        // Rules are configured here, never in a comment (`/* eslint no-eval: "off" */`).
        '@eslint-community/eslint-comments/no-use': [
          'error',
          {
            allow: [
              'eslint-disable',
              'eslint-disable-line',
              'eslint-disable-next-line',
              'eslint-enable',
            ],
          },
        ],
        'no-eval': 'error',
        'no-new-func': 'error',
        'scholion/import-extension': 'error',
        // Everywhere, tests included; the module around DOMPurify will be the one exception (M01).
        'scholion/unchecked-html': 'error',
      },
    },
    {
      // eslint-plugin-jsx-a11y declares ESLint <= 9; @eslint/compat supplies the context methods
      // that ESLint 10 removed (ADR-0014).
      files: ['**/*.tsx'],
      plugins: { 'jsx-a11y': fixupPluginRules(jsxA11y) },
      rules: jsxA11y.flatConfigs.recommended.rules,
    },
    {
      // apps/mcp speaks MCP over stdout, where a stray console.log corrupts the protocol.
      files: ['apps/**', 'packages/**'],
      rules: { 'no-console': ['error', { allow: ['warn', 'error'] }] },
    },
    {
      // Every string users see goes through a macro (docs/tech/i18n.md). Spikes never ship, and
      // tests, their helpers and build configuration are for developers.
      files: ['apps/**', 'packages/**'],
      ignores: [...TEST_FILES, ...DEVELOPER_FILES, ...LANGUAGE_DATA],
      rules: { 'lingui/no-unlocalized-strings': ['error', UNLOCALIZED_STRINGS] },
    },
    {
      files: ['apps/**', 'packages/**'],
      rules: {
        '@typescript-eslint/no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'react-aria-components',
                // The one export without an entry point of its own.
                allowImportNames: ['RouterProvider'],
                message: ONE_ARIA_COMPONENT,
              },
            ],
          },
        ],
      },
    },
    // Flat config replaces a rule's options instead of merging them, so the tests of
    // packages/core get both lists in a block of their own.
    {
      files: ['packages/core/**'],
      rules: {
        'no-restricted-properties': ['error', ...CORE_PROPERTIES],
        'no-restricted-syntax': ['error', ...CORE_SYNTAX],
      },
    },
    {
      // hash-wasm also has hashes, HMAC and PBKDF2: those come from Web Crypto or not at all.
      files: ['packages/crypto/**'],
      rules: {
        '@typescript-eslint/no-restricted-imports': [
          'error',
          {
            paths: [{ name: 'hash-wasm', allowImportNames: ['argon2id'], message: ONLY_ARGON2ID }],
            // A file of the package only as text, as the test that pins its WebAssembly reads it.
            patterns: [{ regex: String.raw`^hash-wasm/(?!.*\?raw$)`, message: ONLY_ARGON2ID }],
          },
        ],
        'no-restricted-syntax': ['error', ...CRYPTO_SYNTAX],
      },
    },
    {
      files: TEST_FILES,
      rules: {
        'no-restricted-syntax': ['error', ...TEST_SYNTAX],
        // Tests read our own index.html and the files that the app writes.
        'scholion/unchecked-html': ['error', { allow: ['parseFromString'] }],
      },
    },
    {
      files: TEST_FILES.map((pattern) => `packages/core/${pattern}`),
      rules: { 'no-restricted-syntax': ['error', ...CORE_SYNTAX, ...TEST_SYNTAX] },
    },
    {
      files: TEST_FILES.map((pattern) => `packages/crypto/${pattern}`),
      rules: { 'no-restricted-syntax': ['error', ...CRYPTO_SYNTAX, ...TEST_SYNTAX] },
    },
    {
      // e2e/ has no React; Playwright's fixtures receive a function named `use`, which the hooks
      // rule would take for React's `use`.
      files: ['e2e/**'],
      rules: { 'react-hooks/rules-of-hooks': 'off' },
    },
    {
      // A spec or helper that imports Playwright's own `test` runs without the guards.
      files: ['e2e/**'],
      // The deployment test's own `test` reaches one deployment instead (docs/tech/quality.md).
      ignores: ['e2e/support/test.ts', 'e2e/deployment/test.ts', LIGHTHOUSE_RUN],
      rules: restrictPlaywright(UNGUARDED_PLAYWRIGHT),
    },
    {
      // The Lighthouse run takes only the path of Playwright's Chromium, which it starts without
      // Playwright and resolving one host (docs/tech/quality.md#lighthouse); nothing else.
      files: [LIGHTHOUSE_RUN],
      rules: restrictPlaywright(UNGUARDED_PLAYWRIGHT.filter((name) => name !== 'chromium')),
    },
  );
}
