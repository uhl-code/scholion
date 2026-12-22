// Splits the plain text of one prose block into sentences
// (docs/tech/versioning.md#sentence-segmentation).
import { candidates } from './candidates.ts';
import { ATOM, withoutAstralLetters } from './characters.ts';
import { de } from './de.ts';
import { en } from './en.ts';
import { fr } from './fr.ts';
import { goesOn } from './judge.ts';
import { withoutSpaces, words, type LanguageRules } from './rules.ts';

export interface SentenceSpan {
  /** UTF-16 offsets. The spans follow each other without a gap and cover the whole text. */
  readonly start: number;
  /** Behind the white space that follows the sentence. */
  readonly end: number;
}

export interface SegmentationOptions {
  /** The content language, a BCP 47 tag; one without rules, or an unusable one, gets the general ones. */
  readonly language: string;
  /** From the project's glossary, such as "Rspr." or "h. M."; an entry without a final dot does nothing. */
  readonly abbreviations?: Iterable<string>;
}

/** Splits the plain text of one prose block. */
export type SentenceSegmenter = (text: string) => SentenceSpan[];

const RULES: Readonly<Record<string, LanguageRules>> = { de, en, fr };
const NO_RULES: LanguageRules = { abbreviations: new Map(), starters: words('') };

const HAS_CONTENT = new RegExp(`[\\p{L}\\p{N}${ATOM}]`, 'u');
/**
 * How much text around a place decides about it. Bounded, so that a pasted text without a single
 * sentence end takes time in proportion to its length.
 */
const WINDOW = 300;

/**
 * Prepares the segmentation for one language and glossary. Preparing costs far more than splitting
 * a block, so make one and keep it.
 */
export function sentenceSegmenter({
  language,
  abbreviations = [],
}: SegmentationOptions): SentenceSegmenter {
  const subtag = languageSubtag(language);
  const rules = RULES[subtag] ?? NO_RULES;
  const segmenter = new Intl.Segmenter(subtag, { granularity: 'sentence' });
  const glossary = new Set(
    Array.from(abbreviations, (entry) =>
      withoutAstralLetters(withoutSpaces(entry).normalize('NFC')),
    ),
  );

  return (text) => {
    const spans: SentenceSpan[] = [];
    let start = 0;
    let judged = 0;
    let hasContent = false;
    for (const { end, line } of candidates(text, segmenter)) {
      hasContent ||= HAS_CONTENT.test(text.slice(judged, end));
      judged = end;
      if (!hasContent || end >= text.length) continue;
      const from = Math.max(start, end - WINDOW);
      const place = {
        // Text from a PDF or a Mac may write "ü" as two characters, the lists never do.
        left: withoutAstralLetters(text.slice(from, end).trimEnd().normalize('NFC')),
        whole: from === start,
        right: text.slice(end, end + WINDOW).normalize('NFC'),
      };
      if (!line && goesOn(place, rules, glossary)) continue;
      spans.push({ start, end });
      start = end;
      hasContent = false;
    }
    const last = spans.at(-1);
    if (last !== undefined && !hasContent && !HAS_CONTENT.test(text.slice(judged))) {
      // "Eigentum verpflichtet. […]": what is left over is no sentence of its own.
      spans[spans.length - 1] = { start: last.start, end: text.length };
    } else if (start < text.length) {
      spans.push({ start, end: text.length });
    }
    return spans;
  };
}

/**
 * The language alone, because extensions of a tag may change how an engine splits ("-u-ss-"). Some
 * valid tags ("x-private", "zh-cmn") are refused by every engine; the text must be split all the
 * same.
 */
function languageSubtag(tag: string): string {
  try {
    return new Intl.Locale(tag).language;
  } catch {
    return 'und';
  }
}
