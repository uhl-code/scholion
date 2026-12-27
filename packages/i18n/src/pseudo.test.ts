import { setupI18n } from '@lingui/core';
import { compileMessage } from '@lingui/message-utils/compileMessage';
import { describe, expect, it } from 'vitest';
import type { PseudoLocale } from './locales.ts';
import { pseudoMessages, pseudoText } from './pseudo.ts';

const ENGLISH = {
  plain: compileMessage('Language'),
  short: compileMessage('Try'),
  element: compileMessage('Hi {name}, <0>open</0> it<1/>'),
  plural: compileMessage(
    '{n, plural, offset:1 =0 {No file} one {# file in <0>x</0>} other {# files of {name}}}',
  ),
  choice: compileMessage('{kind, select, book {Book #1} other {Work}}'),
  date: compileMessage('Since {year, number}'),
};

function show(locale: PseudoLocale, id: keyof typeof ENGLISH, values = {}): string {
  const i18n = setupI18n();
  i18n.loadAndActivate({ locale, locales: 'en', messages: pseudoMessages(ENGLISH, locale) });
  return i18n._(id, values);
}

describe('the pseudo-locales', () => {
  it('I18N-05 a text outside the catalogs looks as if it were in them', () => {
    expect(pseudoText('Language', 'en-XA')).toBe(show('en-XA', 'plain'));
    expect(pseudoText('Language', 'ar-XB')).toBe(show('ar-XB', 'plain'));
    expect(pseudoText('Language', 'de')).toBe('Language');
  });

  it('I18N-05 en-XA is accented, longer and in brackets', () => {
    expect(show('en-XA', 'plain')).toBe('[Ļååñĝûûååĝé]');
    // Without enough vowels, dots make up the length.
    expect(show('en-XA', 'short')).toBe('[Ţŕý··]');
  });

  it('I18N-05 en-XA keeps values, elements, numbers and the forms of a choice', () => {
    expect(show('en-XA', 'element', { name: 'Ada' })).toBe('[Ĥîî Ada, ·<0>ööpééñ</0> îîţ<1/>]');
    expect(show('en-XA', 'plural', { n: 0, name: 'Ada' })).toBe('[Ñöö fîîļéé]');
    expect(show('en-XA', 'plural', { n: 2, name: 'Ada' })).toBe('[1 fîîļéé îîñ <0>x·</0>]');
    expect(show('en-XA', 'plural', { n: 1201, name: 'Ada' })).toBe('[1,200 fîîļééš ööf Ada]');
    expect(show('en-XA', 'choice', { kind: 'book' })).toBe('[Bööööķ #1·]');
    expect(show('en-XA', 'date', { year: 5 })).toBe('[Šîîñçéé 5]');
  });

  it('I18N-05 ar-XB runs from right to left and keeps what is not text', () => {
    expect(show('ar-XB', 'plain')).toBe('\u202ELanguage\u202C');
    expect(show('ar-XB', 'element', { name: 'Ada' })).toBe(
      '\u202EHi \u202CAda\u202E, \u202C<0>\u202Eopen\u202C</0>\u202E it\u202C<1/>',
    );
    expect(show('ar-XB', 'plural', { n: 3, name: 'Ada' })).toBe('2\u202E files of \u202CAda');
  });
});
