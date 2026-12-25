import type { Messages } from '@lingui/core';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { pseudoMessages } from './pseudo.ts';

type Message = Exclude<Messages[string], string>;

/** Text without the characters that make up elements, and `#`, which stands alone in a plural. */
const words = fc
  .string({ unit: 'grapheme', minLength: 1, maxLength: 20 })
  .filter((text) => !/[<>#\u202C\u202E]/.test(text));
const name = fc.constantFrom('name', 'count', '0');
const flat = fc.array(
  fc.oneof(
    words,
    words.map((text) => `<0>${text}</0>`),
    fc.constant('<1/>'),
    name.map((value): [string] => [value]),
    name.map((value): [string, string] => [value, 'number']),
  ),
  { maxLength: 5 },
);
const plural = fc
  .record({ one: flat, other: flat.map((tokens) => ['#', ...tokens]) })
  .map((forms): [string, string, object] => ['count', 'plural', { offset: 1, ...forms }]);
const message: fc.Arbitrary<Message> = fc
  .tuple(flat, fc.option(plural, { nil: undefined }))
  .map(([tokens, choice]) => (choice === undefined ? tokens : [...tokens, choice]));

/** Everything in a message that is not text, in order. */
const skeleton = (value: unknown): unknown => {
  if (typeof value === 'string') return value === '#' ? value : value.match(/<\/?\d\/?>/g);
  if (!Array.isArray(value)) {
    return Object.entries(value as object).map(([key, form]) => [
      key,
      typeof form === 'number' ? form : (form as unknown[]).map(token),
    ]);
  }
  return value.map(token);
};
const token = (part: unknown): unknown =>
  Array.isArray(part) && typeof part[0] === 'string'
    ? [part[0], part[1], typeof part[2] === 'object' ? skeleton(part[2]) : part[2]]
    : skeleton(part);

const pseudo = (value: Message, locale: 'en-XA' | 'ar-XB'): Message =>
  pseudoMessages({ id: value }, locale)['id'] as Message;

describe('the pseudo-locales of any message', () => {
  it('I18N-05: values, elements and the forms of a choice stay in place', async () => {
    await fc.assert(
      fc.property(message, (value) => {
        expect(pseudo(value, 'ar-XB').map(token)).toEqual(value.map(token));
        expect(pseudo(value, 'en-XA').slice(1, -1).map(token)).toEqual(value.map(token));
      }),
    );
  });

  it('I18N-05: en-XA is at least 35 % longer, in brackets', async () => {
    await fc.assert(
      fc.property(words, (text) => {
        const [open, longer, close] = pseudo([text], 'en-XA') as string[];
        expect([open, close]).toEqual(['[', ']']);
        const visible = (part = ''): number =>
          Array.from(part).filter((letter) => letter.trim() !== '').length;
        expect(visible(longer)).toBeGreaterThanOrEqual(visible(text) * 1.35);
      }),
    );
  });

  it('I18N-05: ar-XB changes only the direction', async () => {
    await fc.assert(
      fc.property(message, (value) => {
        const back = JSON.stringify(pseudo(value, 'ar-XB')).replace(/[\u202C\u202E]/g, '');
        expect(back).toBe(JSON.stringify(value));
      }),
    );
  });
});
