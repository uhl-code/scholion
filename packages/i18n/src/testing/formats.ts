// What dates, numbers, lists and sorting look like per language: the same table for Node and for each
// browser engine, whose Intl data differ in age (I18N-04).
import type { Formats } from '../formats.ts';

const MOMENT = new Date('2027-01-05T16:07:00Z');

/** Engines differ on the kind of space, such as the one in front of “PM”. */
const plainSpaces = (text: string): string => text.replace(/\s/gu, ' ');

/** Everything the interface formats, in one row. */
export const formatSamples = (formats: Formats) => ({
  short: formats.date(MOMENT, 'short'),
  medium: formats.date(MOMENT),
  long: formats.date(MOMENT, 'long'),
  time: plainSpaces(formats.time(MOMENT)),
  number: plainSpaces(formats.number(1234567.891)),
  percent: plainSpaces(formats.number(0.256, { style: 'percent' })),
  list: formats.list(['Ada', 'Ben', 'Eve']),
  choice: formats.list(['Ada', 'Ben', 'Eve'], 'disjunction'),
  sorted: ['Zorn', '§ 10', 'Ähre', '§ 9', 'Ahorn', 'öffnen', 'Ofen', 'zahm']
    .sort((a, b) => formats.compare(a, b))
    .join(' '),
});

const SORTED = '§ 9 § 10 Ahorn Ähre Ofen öffnen zahm Zorn';

export const FORMAT_SAMPLES: Readonly<Record<string, ReturnType<typeof formatSamples>>> = {
  'en-US': {
    short: '1/5/27',
    medium: 'Jan 5, 2027',
    long: 'January 5, 2027',
    time: '4:07 PM',
    number: '1,234,567.891',
    percent: '26%',
    list: 'Ada, Ben, and Eve',
    choice: 'Ada, Ben, or Eve',
    sorted: SORTED,
  },
  'en-GB': {
    short: '05/01/2027',
    medium: '5 Jan 2027',
    long: '5 January 2027',
    time: '16:07',
    number: '1,234,567.891',
    percent: '26%',
    list: 'Ada, Ben and Eve',
    choice: 'Ada, Ben or Eve',
    sorted: SORTED,
  },
  'de-DE': {
    short: '05.01.27',
    medium: '05.01.2027',
    long: '5. Januar 2027',
    time: '16:07',
    number: '1.234.567,891',
    percent: '26 %',
    list: 'Ada, Ben und Eve',
    choice: 'Ada, Ben oder Eve',
    sorted: SORTED,
  },
  'de-AT': {
    short: '05.01.27',
    medium: '05.01.2027',
    long: '5. Jänner 2027',
    time: '16:07',
    number: '1 234 567,891',
    percent: '26 %',
    list: 'Ada, Ben und Eve',
    choice: 'Ada, Ben oder Eve',
    sorted: SORTED,
  },
};
