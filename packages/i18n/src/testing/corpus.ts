// The hand-annotated sentences in fixtures/segmentation/ and how well a segmentation meets them.
import de from '../../../../fixtures/segmentation/de.txt?raw';
import en from '../../../../fixtures/segmentation/en.txt?raw';
import fr from '../../../../fixtures/segmentation/fr.txt?raw';
import {
  sentenceSegmenter,
  type SentenceSegmenter,
  type SentenceSpan,
} from '../segmentation/index.ts';

export const CORPORA = { de, en, fr } as const;
export type CorpusLanguage = keyof typeof CORPORA;
export const CORPUS_LANGUAGES: readonly CorpusLanguage[] = ['de', 'en', 'fr'];

export interface Passage {
  /** The kind of text, from the heading above it: "law", "statute", … */
  readonly kind: string;
  readonly text: string;
  readonly spans: readonly SentenceSpan[];
}

const TOKENS: Readonly<Record<string, string>> = {
  '{atom}': '\uFFFC',
  '{nbsp}': '\u00A0',
  '{nnbsp}': '\u202F',
};

/** The format is described in fixtures/segmentation/README.md. */
export function parseCorpus(source: string): Passage[] {
  let kind = '';
  return source.split(/\n{2,}/u).flatMap((block) => {
    const lines = block.split('\n').filter((line) => line !== '');
    const heading = /^# (?<kind>.+)$/u.exec(lines[0] ?? '')?.groups?.['kind'];
    if (heading !== undefined) {
      kind = heading;
      return [];
    }
    const sentences = lines.map((line) =>
      line.replace(/\{[^}]*\}/gu, (token) => {
        const character = TOKENS[token];
        if (character === undefined) throw new Error(`Unknown token ${token} in "${line}".`);
        return character;
      }),
    );
    let end = 0;
    const spans = sentences.map((sentence, index) => {
      const start = end;
      end += sentence.length + (index < sentences.length - 1 ? 1 : 0);
      return { start, end };
    });
    return sentences.length === 0 ? [] : [{ kind, text: sentences.join(' '), spans }];
  });
}

export interface Score {
  readonly sentences: number;
  /** Annotated sentences the segmentation returns with exactly their start and end. */
  readonly correct: number;
  /** One line for each passage that differs, with "|" between the sentences found. */
  readonly misses: readonly string[];
}

export function score(passages: readonly Passage[], segment: SentenceSegmenter): Score {
  let sentences = 0;
  let correct = 0;
  const misses: string[] = [];
  for (const { text, spans } of passages) {
    const found = segment(text);
    const keys = new Set(found.map(({ start, end }) => `${String(start)}-${String(end)}`));
    const met = spans.filter(({ start, end }) => keys.has(`${String(start)}-${String(end)}`));
    sentences += spans.length;
    correct += met.length;
    if (met.length < spans.length || found.length !== spans.length) {
      misses.push(found.map(({ start, end }) => text.slice(start, end)).join('|'));
    }
  }
  return { sentences, correct, misses };
}

export interface Accuracy {
  readonly language: CorpusLanguage;
  /** What the engine's own `Intl.Segmenter` finds without any rule. */
  readonly engine: Score;
  readonly rules: Score;
  /** The rules on statutes, opinions and other legal prose only. */
  readonly legal: Score;
}

export function accuracy(language: CorpusLanguage): Accuracy {
  const passages = parseCorpus(CORPORA[language]);
  const legal = passages.filter(({ kind }) => kind === 'law' || kind === 'statute');
  const segmenter = new Intl.Segmenter(language, { granularity: 'sentence' });
  const rules = sentenceSegmenter({ language });
  return {
    language,
    engine: score(passages, (text) =>
      Array.from(segmenter.segment(text), ({ index, segment }) => ({
        start: index,
        end: index + segment.length,
      })),
    ),
    rules: score(passages, rules),
    legal: score(legal, rules),
  };
}
