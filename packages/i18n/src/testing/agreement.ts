// Whether an engine splits texts as every other one does. A user's laptop and iPad must find the
// same sentences, or their sentence histories drift apart; so Node and each browser split the same
// texts and must reach the same fingerprints, which are committed here.
import { sentenceSegmenter } from '../segmentation/index.ts';
import { CORPORA, CORPUS_LANGUAGES, parseCorpus, type CorpusLanguage } from './corpus.ts';

/** Chosen for what decides about a sentence end, and for where engines' Unicode data differ. */
const PIECES: readonly string[] = [
  ...['a', 'B', 'T', 'der ', 'Der ', 'Er ', 'The ', 'une ', 'Une ', 'É', 'é', 'ß', 'pH ', 'BGB '],
  ...['1', '12', '3.', 'II', '§ ', '%', 'S.', 'Abs. ', 'z. B. ', 'Art. ', 'ff.', 'al. ', 'p. '],
  ...['.', '. ', '.. ', '...', '…', '… ', '!', '! ', '?', '? ', '?!', '‽ '],
  ...[';', '; ', ': ', ', ', ' – ', '-', '„', '“', '”', '"', "'", '’', '«', '»', '« ', ' »', '‹'],
  ...['(', ')', '[', ']', '[…] ', ' ', '  ', '\t', '\u00A0', '\u202F', '\u200B', '\u00AD'],
  ...['\n', '\r\n', '\u2028', '\u2029', '\uFFFC', '\u00B9', '\u00B2 ', 'α', 'Ω', 'ж', 'Ж'],
  ...['a\u0301', '😀', '𝑥', '中', '。', '！', '？ ', 'ا', '؟ ', '۔ ', '। '],
];
const TEXTS_PER_SLICE = 1000;
const SLICES = 12;

/**
 * One for the corpus, then one for every 1,000 texts put together at random. They change with the
 * rules, the corpus and the texts above: copy the new ones from the failing unit test, and only
 * when the sentences changed on purpose.
 */
export const EXPECTED_FINGERPRINTS: readonly string[] = [
  '230919ea',
  '78ef7109',
  '74dc221d',
  '89d68f19',
  '87fae5cc',
  '7733400c',
  'e6fd6e46',
  '50bab988',
  '32ffd42c',
  '268f6ce4',
  'fcf02822',
  'f084d3d1',
  'b1fe7e07',
];

/** The Lehmer generator: the same texts everywhere, also where fast-check does not run. */
function* randomNumbers(seed: number): Generator<number, never> {
  let state = seed;
  for (;;) {
    state = (state * 48_271) % 2_147_483_647;
    yield state / 2_147_483_647;
  }
}

export interface AgreementSample {
  readonly language: CorpusLanguage;
  readonly text: string;
}

export function agreementSamples(): AgreementSample[][] {
  const corpus = CORPUS_LANGUAGES.flatMap((language) =>
    parseCorpus(CORPORA[language]).map(({ text }) => ({ language, text })),
  );
  const random = randomNumbers(20_261_222);
  const below = (limit: number): number => Math.floor(random.next().value * limit);
  const sample = (): AgreementSample => ({
    language: CORPUS_LANGUAGES[below(CORPUS_LANGUAGES.length)] ?? 'de',
    text: Array.from({ length: 2 + below(20) }, () => PIECES[below(PIECES.length)]).join(''),
  });
  return [
    corpus,
    ...Array.from({ length: SLICES }, () => Array.from({ length: TEXTS_PER_SLICE }, sample)),
  ];
}

const SEGMENTERS = {
  de: sentenceSegmenter({ language: 'de' }),
  en: sentenceSegmenter({ language: 'en' }),
  fr: sentenceSegmenter({ language: 'fr' }),
};

/** Where the sentences of a text end. */
export const sentenceEnds = ({ language, text }: AgreementSample): number[] =>
  SEGMENTERS[language](text).map(({ end }) => end);

/** FNV-1a over where the sentences end; enough to tell two results apart, not a secure hash. */
function hashEnds(samples: readonly AgreementSample[]): number {
  let hash = 0x811c9dc5;
  for (const sample of samples) {
    for (const char of `${sentenceEnds(sample).join(',')};`) {
      hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
    }
  }
  return hash;
}

const fingerprint = (samples: readonly AgreementSample[]): string =>
  hashEnds(samples).toString(16).padStart(8, '0');

/**
 * One character per text: finds the texts in which an engine differs, where a fingerprint only says
 * that some do. One difference in 32 goes unnoticed, which is no loss when looking for the cause.
 */
export const textMarks = (samples: readonly AgreementSample[]): string =>
  samples.map((sample) => (hashEnds([sample]) % 32).toString(32)).join('');

export const fingerprints = (): string[] => agreementSamples().map(fingerprint);
