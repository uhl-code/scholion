import { describe, expect, it } from 'vitest';
import {
  availableLocales,
  formattingLocale,
  localeDirection,
  localeName,
  negotiateLocale,
} from './locales.ts';

describe('the language a visitor gets', () => {
  it.each([
    [['de-AT', 'en'], 'de'],
    [['de-Latn-CH-1996'], 'de'],
    [['DE'], 'de'],
    [['en-GB', 'de'], 'en'],
    // French has no catalog yet, so the next wish counts, not English at once.
    [['fr-CA', 'de-DE', 'en'], 'de'],
    [['fr'], 'en'],
    [[], 'en'],
    // Not German, though it starts with the same letters.
    [['den', 'dept'], 'en'],
    // Nothing a browser may send breaks it.
    [['', '-', '*', 'i-klingon', 'de'], 'de'],
  ])('I18N-01 %j is answered with %s', (requested, expected) => {
    expect(negotiateLocale(requested)).toBe(expected);
  });

  it('I18N-05 a pseudo-locale comes only when it is asked for by its name', () => {
    const all = availableLocales(true);
    expect(negotiateLocale(['en-XA'], all)).toBe('en-XA');
    expect(negotiateLocale(['ar-EG', 'en-US'], all)).toBe('en');
    expect(negotiateLocale(['en-XA'], availableLocales(false))).toBe('en');
  });

  it('I18N-01 each language names itself and knows its direction', () => {
    expect(availableLocales(true).map((locale) => [localeName(locale), localeDirection(locale)]))
      .toMatchInlineSnapshot(`
        [
          [
            "English",
            "ltr",
          ],
          [
            "Deutsch",
            "ltr",
          ],
          [
            "Test: longer text",
            "ltr",
          ],
          [
            "Test: right to left",
            "rtl",
          ],
        ]
      `);
  });
});

describe('the regional variant for dates and numbers', () => {
  it.each([
    ['de', ['de-AT', 'en'], 'de-AT'],
    ['en', ['de-AT', 'en-GB', 'en-US'], 'en-GB'],
    ['de', ['en-GB'], 'de'],
    ['en-XA', ['en-GB'], 'en-GB'],
    ['ar-XB', ['ar-EG'], 'en'],
    // A tag that Intl refuses would throw in every date later on.
    ['en', ['en-US@posix', 'en-CA'], 'en-CA'],
  ] as const)('I18N-04 %s with %j formats as %s', (locale, requested, expected) => {
    expect(formattingLocale(locale, requested)).toBe(expected);
  });
});
