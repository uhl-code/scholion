// Pseudo-locales (docs/tech/i18n.md, "Pseudo-localisation"), made from the English catalog when they
// are chosen: no catalog of their own could fall behind, and no translator ever sees one.
import type { Messages } from '@lingui/core';
import type { PseudoLocale, UiLocale } from './locales.ts';

type Message = Messages[string];
type Token = Exclude<Message, string>[number];
type MapText = (text: string) => string;

/** Accented forms that the Latin and Latin Extended files of the app's typefaces contain. */
const ACCENTED = new Map(
  Array.from('AaCcDdEeGgHhIiJjKkLlNnOoRrSsTtUuWwYyZz', (letter, index) => [
    letter,
    Array.from('ÅåÇçÐðÉéĜĝĤĥÎîĴĵĶķĻļÑñÖöŔŕŠšŢţÛûŴŵÝýŽž')[index] ?? letter,
  ]),
);

/** How much longer a translation of a short English text may well be. */
const GROWTH = 0.35;

/** Longer by a good third: its vowels doubled, as many as it takes, then dots at the end. */
function lengthen(text: string): string {
  const letters = Array.from(text);
  let missing = Math.ceil(letters.filter((letter) => letter.trim() !== '').length * GROWTH);
  const longer = letters.map((letter) => {
    if (missing === 0 || !/[aeiou]/i.test(letter)) return letter;
    missing -= 1;
    return letter + letter.toLowerCase();
  });
  return longer.join('') + '·'.repeat(missing);
}

const accent: MapText = (text) =>
  Array.from(lengthen(text), (letter) => ACCENTED.get(letter) ?? letter).join('');

/** Right-to-left override and the end of it: the browser sets the letters in between backwards. */
const mirror: MapText = (text) => (text.trim() === '' ? text : `\u202E${text}\u202C`);

/** Placeholders for elements in a message, such as `<0>` and `</0>`, which stay as they are. */
const TAG = /(<\/?\w+\/?>)/;

const mapParts = (text: string, map: MapText): string =>
  text
    .split(TAG)
    .map((part, index) => (index % 2 === 1 || part === '' ? part : map(part)))
    .join('');

function mapToken(token: Token, map: MapText, inPlural: boolean): Token {
  // The number of a plural stands in its forms as a token `#` of its own.
  if (typeof token === 'string') return inPlural && token === '#' ? token : mapParts(token, map);
  const [name, type, format] = token;
  if (type !== 'plural' && type !== 'selectordinal' && type !== 'select') return token;
  // Lingui's types leave the forms of a choice open; its compiler writes a message for each, and a
  // number for the offset of a plural.
  const forms = Object.entries(format as Record<string, Message | number | undefined>);
  return [
    name,
    type,
    Object.fromEntries(
      forms.map(([form, message]) => [
        form,
        message === undefined || typeof message === 'number'
          ? message
          : mapMessage(message, map, type !== 'select'),
      ]),
    ),
  ];
}

const mapMessage = (message: Message, map: MapText, inPlural = false): Message =>
  typeof message === 'string'
    ? mapParts(message, map)
    : message.map((token) => mapToken(token, map, inPlural));

/** Brackets around a whole message show where a layout cuts it off. */
const bracket = (message: Message): Message =>
  typeof message === 'string' ? `[${message}]` : ['[', ...message, ']'];

/** The English messages as the pseudo-locale shows them; placeholders and elements stay. */
export function pseudoMessages(english: Messages, locale: PseudoLocale): Messages {
  const convert = (message: Message): Message =>
    locale === 'en-XA' ? bracket(mapMessage(message, accent)) : mapMessage(message, mirror);
  return Object.fromEntries(Object.entries(english).map(([id, message]) => [id, convert(message)]));
}

/** A text that is in no catalog, such as a sample in the gallery, as a language of the list shows it. */
export function pseudoText(text: string, locale: UiLocale): string {
  if (locale === 'en-XA') return `[${mapParts(text, accent)}]`;
  return locale === 'ar-XB' ? mapParts(text, mirror) : text;
}
