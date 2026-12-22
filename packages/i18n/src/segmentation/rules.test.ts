import { expect, it } from 'vitest';
import { de } from './de.ts';
import { en } from './en.ts';
import { fr } from './fr.ts';
import { abbreviations } from './rules.ts';

it('M00-12: an abbreviation in two lists is refused, because only one could apply', () => {
  expect(() => abbreviations({ joins: 'vgl. u.a.', mayEnd: 'u.a.', ends: '', number: '' })).toThrow(
    '"u.a."',
  );
});

it.each(Object.entries({ de, en, fr }))(
  'M00-12: the lists of %s are written the way they are looked up',
  (_language, rules) => {
    for (const entry of rules.abbreviations.keys()) expect(entry).toMatch(/^\S*\.$/u);
    for (const word of rules.starters) expect(word).toBe(word.toLowerCase().normalize('NFC'));
  },
);
