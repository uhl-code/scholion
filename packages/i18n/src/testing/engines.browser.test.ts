// The segmentation in each browser engine, whose `Intl.Segmenter` and Unicode data are its own.
import { expect, it } from 'vitest';
import { sentenceSegmenter } from '../segmentation/index.ts';
import { EXPECTED_FINGERPRINTS, fingerprints } from './agreement.ts';
import { accuracy, CORPUS_LANGUAGES } from './corpus.ts';

it.each(CORPUS_LANGUAGES)(
  'M00-12: this engine splits the corpus in %s as annotated',
  (language) => {
    const { rules, legal } = accuracy(language);
    expect(rules.misses).toEqual([]);
    expect(legal.correct / legal.sentences).toBeGreaterThanOrEqual(0.98);
  },
);

it('M00-12: this engine finds the sentences behind a million full stops', () => {
  // WebKit's regular expressions gave up here without an error, and the last sentences were lost.
  const text = `Kap${'.'.repeat(1_000_000)} Der Anspruch besteht. Die Klage ist zulässig.`;
  expect(sentenceSegmenter({ language: 'de' })(text)).toHaveLength(3);
});

it('M00-12: this engine splits 12,000 random texts exactly as every other one', () => {
  expect(fingerprints()).toEqual(EXPECTED_FINGERPRINTS);
});
