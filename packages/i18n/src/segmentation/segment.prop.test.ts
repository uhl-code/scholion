import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { agreementSamples } from '../testing/agreement.ts';
import { sentenceSegmenter } from './index.ts';

const segmenter = fc
  .constantFrom('de', 'en', 'fr', 'it', 'ja', 'ar', 'und')
  .map((language) => sentenceSegmenter({ language, abbreviations: ['Rspr.', 'h. M.'] }));
/** Pieces that decide about a sentence end, among any other characters. */
const piece = fc.oneof(
  fc.constantFrom(...agreementSamples().flatMap((slice) => slice.slice(0, 5).map((s) => s.text))),
  fc.constantFrom('. ', '? ', '.', '…', ' ', '\n', '(', ')', '„', '“ ', '1.', 'z. B. ', 'Er '),
  fc.string({ unit: 'binary', maxLength: 5 }),
);
const text = fc.array(piece, { maxLength: 30 }).map((pieces) => pieces.join(''));

describe('the sentences of any text', () => {
  it('M00-12: follow each other without a gap, are never empty and cover the whole text', async () => {
    await fc.assert(
      fc.property(text, segmenter, (value, split) => {
        const spans = split(value);
        let position = 0;
        for (const { start, end } of spans) {
          expect(start).toBe(position);
          expect(end).toBeGreaterThan(start);
          position = end;
        }
        expect(position).toBe(value.length);
      }),
    );
  });

  it('M00-12: start with their first character: white space belongs to the sentence in front', async () => {
    await fc.assert(
      fc.property(text, segmenter, (value, split) => {
        for (const { start, end } of split(value).slice(1)) {
          expect(value.slice(start, end)).toMatch(/^\S/u);
        }
      }),
    );
  });

  it('M00-12: never end inside a character', async () => {
    await fc.assert(
      fc.property(text, segmenter, (value, split) => {
        for (const { start, end } of split(value)) {
          expect(value.slice(start, end).isWellFormed()).toBe(true);
        }
      }),
    );
  });

  it('M00-12: all but the last of several hold a word, a number or an atom', async () => {
    await fc.assert(
      fc.property(text, segmenter, (value, split) => {
        const spans = split(value);
        for (const { start, end } of spans.length > 1 ? spans : []) {
          expect(value.slice(start, end)).toMatch(/[\p{L}\p{N}\uFFFC]/u);
        }
      }),
    );
  });

  it('M00-12: do not depend on what was split before', async () => {
    await fc.assert(
      fc.property(text, text, segmenter, (value, other, split) => {
        const before = split(value);
        split(other);
        expect(split(value)).toEqual(before);
      }),
    );
  });
});
