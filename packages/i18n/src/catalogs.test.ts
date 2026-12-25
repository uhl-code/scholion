import { describe, expect, it } from 'vitest';
import { loadMessages } from './catalogs.ts';
import { availableLocales } from './locales.ts';

type Message = Awaited<ReturnType<typeof loadMessages>>[string];
type Choice = Record<string, Message | number | undefined>;

/**
 * The values and elements of a message, sorted, because a translation may order them differently; of
 * a plural or a choice those of `other`, because languages have different plural forms.
 */
const parts = (message: Message): string[] =>
  (typeof message === 'string' ? [message] : message)
    .flatMap((token) => {
      if (typeof token === 'string') return token.match(/<\/?\w+\/?>|^#$/g) ?? [];
      const [name, type, format] = token;
      const other = typeof format === 'object' ? (format as Choice)['other'] : undefined;
      const nested = typeof other === 'object' || typeof other === 'string' ? parts(other) : [];
      return [`{${name}${type === undefined ? '' : `, ${type}`}}`, ...nested];
    })
    .sort();

/**
 * What a text must not contain: control and direction characters, which can hide or turn around what
 * it says, and the escapes `\u` and `\x`, which Lingui resolves only when it shows the message.
 */
const HIDDEN = /[\p{Cc}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]|\\[ux]/u;

describe('the comparison of translations', () => {
  it('I18N-05 sees a missing, a renamed and a repeated part, but not another order', () => {
    const english: Message = ['<0>Open</0> ', ['title'], ' of ', ['count', 'number']];
    expect(parts([['count', 'number'], ': ', ['title'], ' <0>öffnen</0>'])).toEqual(parts(english));
    for (const wrong of [
      ['<0>Öffnen</0> ', ['titel'], ' von ', ['count', 'number']],
      ['Öffnen ', ['title'], ' von ', ['count', 'number']],
      ['<0>Öffnen</0> <0>Abbrechen</0> ', ['title'], ' von ', ['count', 'number']],
      ['<0>Öffnen</0> ', ['title'], ' von ', ['count']],
    ] satisfies Message[]) {
      expect(parts(wrong), JSON.stringify(wrong)).not.toEqual(parts(english));
    }
    const plural = (other: string[]): Message => [['n', 'plural', { one: ['ein Satz'], other }]];
    expect(parts(plural(['#', ' Sätze']))).toEqual(['#', '{n, plural}']);
    expect(parts(plural(['viele Sätze']))).toEqual(['{n, plural}']);
  });

  it('I18N-05 sees characters that hide what a text says', () => {
    expect('Löschen \u202Enehcerbba').toMatch(HIDDEN);
    expect(String.raw`\u003c1\u003eAbbrechen`).toMatch(HIDDEN);
    expect('Ohne\u00A0Konto – „alles“ bleibt.').not.toMatch(HIDDEN);
  });
});

describe('the catalogs', () => {
  it('I18N-05 every translation keeps the values and elements of the English message', async () => {
    const english = await loadMessages('en');
    expect(Object.keys(english).length).toBeGreaterThan(0);
    for (const locale of availableLocales(false)) {
      const translated = await loadMessages(locale);
      expect(Object.keys(translated).sort(), locale).toEqual(Object.keys(english).sort());
      for (const [id, message] of Object.entries(english)) {
        const translation = translated[id] ?? '';
        const name = `${locale}: ${JSON.stringify(message)}`;
        expect(parts(translation), name).toEqual(parts(message));
        expect(JSON.stringify(translation), name).not.toMatch(HIDDEN);
      }
    }
  });

  it('I18N-05 the pseudo-locales have every English message', async () => {
    const english = Object.keys(await loadMessages('en'));
    for (const locale of ['en-XA', 'ar-XB'] as const) {
      expect(Object.keys(await loadMessages(locale))).toEqual(english);
    }
  });
});
