import type { ESLint } from 'eslint';
import { importExtension } from './import-extension.ts';
import { uncheckedHtml } from './unchecked-html.ts';

/** Rules of this repository that no published plugin offers. */
export const scholionPlugin = {
  meta: { name: 'scholion' },
  rules: { 'import-extension': importExtension, 'unchecked-html': uncheckedHtml },
} satisfies ESLint.Plugin;
