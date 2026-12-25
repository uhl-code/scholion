import { availableLocales } from '@scholion/i18n';
import type { Plugin } from 'vite';

/** One of React Aria's own texts for screen readers: `…/react-aria/dist/private/intl/menu/de-DE.mjs`. */
const TEXTS =
  /[\\/]node_modules[\\/](?:react-aria|react-aria-components|react-stately)[\\/]dist[\\/]private[\\/]intl[\\/](?:.*[\\/])?([a-z]{2,3})-[A-Z]{2}\.m?js$/;

/** The language of a file with React Aria's texts; none for every other file. */
export const ariaTextLanguage = (id: string): string | undefined => TEXTS.exec(id)?.[1];

/**
 * Leaves React Aria's own texts out of a build in the languages the app does not have. Every
 * component brings them in 34 languages, and no page could ever show the others: React Aria is told
 * the language of the app, skips a language without texts and falls back to English.
 */
export function ariaLanguages(locales: readonly string[] = availableLocales(false)): Plugin {
  // By language, not by locale: React Aria has `pt-BR` and `pt-PT`, the app may have either.
  const kept = new Set(locales.map((locale) => new Intl.Locale(locale).language));
  return {
    name: 'scholion:aria-languages',
    apply: 'build',
    enforce: 'pre',
    load(id) {
      const language = ariaTextLanguage(id);
      return language === undefined || kept.has(language) ? null : 'export default undefined;';
    },
  };
}
