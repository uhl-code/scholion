// The segmentation of @scholion/i18n in the browser at hand (M00-12): Playwright's WebKit is not
// the Safari of an iPad, whose Unicode data come with its system.
import { sentenceSegmenter } from '@scholion/i18n';
import {
  accuracy,
  CORPORA,
  CORPUS_LANGUAGES,
  agreementSamples,
  EXPECTED_FINGERPRINTS,
  fingerprints,
  parseCorpus,
  sentenceEnds,
  textMarks,
} from '@scholion/i18n/testing';
import type { ResultTable } from '../shared/page.ts';
import { EXPECTED_MARKS } from './expected-marks.ts';

/** Enough to see the cause, and short enough to paste. */
const REPORTED_TEXTS = 40;

/** A text this browser splits differently, with what its own `Intl.Segmenter` makes of it. */
export interface DifferentText {
  readonly part: number;
  readonly index: number;
  readonly language: string;
  readonly text: string;
  readonly ends: readonly number[];
  readonly engineEnds: readonly number[];
}

export interface SegmentationResults {
  readonly languages: readonly {
    readonly language: string;
    readonly sentences: number;
    readonly engineCorrect: number;
    readonly rulesCorrect: number;
    readonly legalSentences: number;
    readonly legalCorrect: number;
    /** Passages split wrongly, "|" between the sentences found. */
    readonly misses: readonly string[];
  }[];
  readonly agreement: {
    readonly parts: number;
    readonly different: readonly number[];
    /** How many texts differ; `texts` holds the first of them. */
    readonly differentTexts: number;
    readonly texts: readonly DifferentText[];
  };
  readonly timing: { readonly words: number; readonly ms: number };
}

/** German blocks, the corpus over and over, until they hold this many words. */
export function germanBlocks(words: number): { blocks: string[]; words: number } {
  const passages = parseCorpus(CORPORA.de).map(({ text }) => text);
  const blocks: string[] = [];
  let count = 0;
  while (count < words) {
    const block = passages[blocks.length % passages.length] ?? '';
    blocks.push(block);
    count += block.split(/\s+/u).length;
  }
  return { blocks, words: count };
}

/** The texts whose mark is not the expected one. */
export function differentTexts(expected: readonly string[]): DifferentText[] {
  return agreementSamples().flatMap((samples, part) => {
    const marks = textMarks(samples);
    return samples.flatMap((sample, index) => {
      if (marks[index] === expected[part]?.[index]) return [];
      const { language, text } = sample;
      const engine = new Intl.Segmenter(language, { granularity: 'sentence' });
      const engineEnds = Array.from(engine.segment(text), (it) => it.index + it.segment.length);
      return [{ part, index, language, text, ends: sentenceEnds(sample), engineEnds }];
    });
  });
}

export interface CheckDependencies {
  readonly now: () => number;
  readonly progress: (note: string) => void;
  /** Lets the browser show the progress before the next step blocks it. */
  readonly pause: () => Promise<void>;
}

export async function checkSegmentation(
  words: number,
  { now, progress, pause }: CheckDependencies,
): Promise<SegmentationResults> {
  progress('Splitting the annotated sentences…');
  await pause();
  const languages = CORPUS_LANGUAGES.map((language) => {
    const { engine, rules, legal } = accuracy(language);
    return {
      language,
      sentences: rules.sentences,
      engineCorrect: engine.correct,
      rulesCorrect: rules.correct,
      legalSentences: legal.sentences,
      legalCorrect: legal.correct,
      misses: rules.misses,
    };
  });
  progress('Splitting random texts…');
  await pause();
  const different = fingerprints().flatMap((found, index) =>
    found === EXPECTED_FINGERPRINTS[index] ? [] : [index],
  );
  const texts = different.length === 0 ? [] : differentTexts(EXPECTED_MARKS);
  progress('Timing…');
  await pause();
  const german = germanBlocks(words);
  const split = sentenceSegmenter({ language: 'de' });
  const start = now();
  for (const block of german.blocks) split(block);
  const ms = Math.round((now() - start) * 10) / 10;
  return {
    languages,
    agreement: {
      parts: EXPECTED_FINGERPRINTS.length,
      different,
      differentTexts: texts.length,
      texts: texts.slice(0, REPORTED_TEXTS),
    },
    timing: { words: german.words, ms },
  };
}

export function segmentationTable(results: SegmentationResults): ResultTable {
  const share = (correct: number, all: number): string =>
    `${((100 * correct) / all).toFixed(1)} % (${String(correct)}/${String(all)})`;
  const { agreement, timing } = results;
  return {
    caption: 'Sentences found as annotated',
    head: ['', 'Browser alone', 'With our rules', 'Legal prose'],
    rows: [
      ...results.languages.map((each) => [
        each.language,
        share(each.engineCorrect, each.sentences),
        share(each.rulesCorrect, each.sentences),
        share(each.legalCorrect, each.legalSentences),
      ]),
      [
        'Same as every other browser',
        '',
        agreement.different.length === 0
          ? 'yes'
          : `no (${String(agreement.differentTexts)} texts in parts ${agreement.different.join(', ')})`,
        '',
      ],
      [`${timing.words.toLocaleString('en')} words`, '', `${String(timing.ms)} ms`, ''],
    ],
  };
}
