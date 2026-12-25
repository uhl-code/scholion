// Where messages are found and where their translations live (docs/tech/i18n.md, "UI translation").
// `pnpm i18n:extract`, `pnpm i18n:compile`, the build of the web app and Vitest read it.
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@lingui/conf';
import { formatter } from '@lingui/format-po';
import { createSwcExtractor } from '@lingui/native-tools';
import { LOCALES, SOURCE_LOCALE } from './src/locales.ts';

export default defineConfig({
  rootDir: fileURLToPath(new URL('../../', import.meta.url)),
  sourceLocale: SOURCE_LOCALE,
  locales: [...LOCALES],
  catalogs: [
    {
      path: '<rootDir>/packages/i18n/locales/{locale}/messages',
      // Files, not folders: Lingui looks into a folder only when its path has no pattern.
      include: ['<rootDir>/{apps,packages}/*/src/**/*.{ts,tsx}'],
      exclude: ['**/node_modules/**', '**/*.test.ts', '**/*.test.tsx', '**/src/testing/**'],
    },
  ],
  // Without line numbers, a change above a message leaves the catalogs alone.
  format: formatter({ lineNumbers: false }),
  // The code that compiles the macros also finds them, so both agree on every message ID (ADR-0017).
  extractors: [createSwcExtractor()],
});
