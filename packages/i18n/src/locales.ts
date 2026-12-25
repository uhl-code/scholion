// The languages of the interface (docs/tech/i18n.md, "UI translation"): which ones exist, which one a
// visitor gets, and which regional variant formats dates and numbers for them.

/** The language the messages are written in; every other catalog translates it. */
export const SOURCE_LOCALE = 'en';

/** The languages with a catalog in `locales/`. */
export const LOCALES = ['en', 'de'] as const;

/**
 * English made strange, to find what a translation would break: `en-XA` is longer and accented,
 * `ar-XB` runs from right to left. For development and test builds only.
 */
export const PSEUDO_LOCALES = ['en-XA', 'ar-XB'] as const;

export type TranslatedLocale = (typeof LOCALES)[number];
export type PseudoLocale = (typeof PSEUDO_LOCALES)[number];
export type UiLocale = TranslatedLocale | PseudoLocale;

/** The languages of a build, with or without the pseudo-locales. */
export const availableLocales = (withPseudoLocales: boolean): readonly UiLocale[] =>
  withPseudoLocales ? [...LOCALES, ...PSEUDO_LOCALES] : LOCALES;

interface LocaleInfo {
  /** The language in its own words, as a list of languages shows it to someone looking for theirs. */
  readonly name: string;
  readonly direction: 'ltr' | 'rtl';
  /** The language whose rules for dates, numbers and plurals apply. */
  readonly formats: TranslatedLocale;
}

const INFO: Readonly<Record<UiLocale, LocaleInfo>> = {
  en: { name: 'English', direction: 'ltr', formats: 'en' },
  de: { name: 'Deutsch', direction: 'ltr', formats: 'de' },
  'en-XA': { name: 'Test: longer text', direction: 'ltr', formats: 'en' },
  'ar-XB': { name: 'Test: right to left', direction: 'rtl', formats: 'en' },
};

export const localeName = (locale: UiLocale): string => INFO[locale].name;
export const localeDirection = (locale: UiLocale): 'ltr' | 'rtl' => INFO[locale].direction;

/** `de-AT` → `de-at`, `de`: a language tag and what is left as subtags drop off its end. */
function* fallbacks(tag: string): Generator<string> {
  let rest = tag.toLowerCase();
  while (rest !== '') {
    yield rest;
    rest = rest.slice(0, Math.max(0, rest.lastIndexOf('-')));
  }
}

/**
 * The language to show: the first of `requested` (most wanted first, as in `navigator.languages`)
 * that is available, each tried with its fallbacks (`de-AT → de`) before the next; else English.
 */
export function negotiateLocale(
  requested: readonly string[],
  available: readonly UiLocale[] = LOCALES,
): UiLocale {
  for (const tag of requested) {
    for (const candidate of fallbacks(tag)) {
      const match = available.find((locale) => locale.toLowerCase() === candidate);
      if (match !== undefined) return match;
    }
  }
  return SOURCE_LOCALE;
}

/** Whether `Intl` takes the tag; browsers have reported some it refuses, such as `en-US@posix`. */
function isLanguageTag(tag: string): boolean {
  try {
    return Intl.getCanonicalLocales(tag).length > 0;
  } catch {
    return false;
  }
}

/**
 * The locale for `Intl` that goes with an interface language: the visitor's own regional variant of
 * it when they have one, so that someone from Austria reads “Jänner” and someone from Britain
 * 24/12/2026, though the interface knows only `de` and `en`.
 */
export function formattingLocale(locale: UiLocale, requested: readonly string[]): string {
  const { formats } = INFO[locale];
  const regional = requested.find(
    (tag) => tag.toLowerCase().split('-', 1)[0] === formats && isLanguageTag(tag),
  );
  return regional ?? formats;
}
