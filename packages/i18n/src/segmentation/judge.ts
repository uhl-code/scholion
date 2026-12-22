// Whether a sentence goes on behind a place where it could end.
import { ATOM, CLOSERS, MARKERS, TERMINATORS } from './characters.ts';
import { withoutSpaces, type AbbreviationKind, type LanguageRules } from './rules.ts';

export interface Place {
  /** The sentence so far, or its last characters, without the white space at the end. */
  readonly left: string;
  /** Whether `left` begins where the sentence does. */
  readonly whole: boolean;
  /** The beginning of what follows. */
  readonly right: string;
}

/**
 * "1.", "A.", "IV. 2.", "(2) a." in front of a sentence. A single "I" matches one way only: with
 * two ways, a list of 40 of them would take the expression hours.
 */
const ENUMERATOR = /^[\s([]*(?:(?:\d{1,3}|\p{L}|[IVXLC]{2,})(?:\.\)?|\))\s*)+$/u;
const ENUMERATOR_INSIDE = /[:;]\s+(?:\d{1,3}|[a-zA-Z]|[IVXLC]+)\.$/u;
const DOTS = '(?:…|\\.\\s?\\.\\s?\\.)';
/** An omission in a quotation: "[…]", "(...)". */
const OMISSION = new RegExp(`[[(]${DOTS}[\\])]$`, 'u');
const ELLIPSIS = new RegExp(`${DOTS}[${CLOSERS}${MARKERS}]*$`, 'u');
/** "„… vernichten.“ (S. 79).": a quotation that ends with a sentence, then its reference. */
const QUOTATION_END = new RegExp(`[${TERMINATORS}][${CLOSERS}${MARKERS}]*["'”“’‘»«›‹]$`, 'u');
const REFERENCE = /^\([^()]*\)\s?[.,;:]/u;
/** "13 Pa. 631": volume, reporter, page. */
const VOLUME_AND_REPORTER = /\d\s\p{Lu}\p{L}*\.$/u;
/** "App. 294.", "Rep. 14/2530", "(SD Miss. 2019)": a number that ends a reference opens no sentence. */
const SHORT_NAME = /(?<!\p{L})\p{Lu}\p{L}{0,4}\.$/u;
const PUNCTUATION = new RegExp(`^[${TERMINATORS},;:]`, 'u');
const CLOSING_NUMBER = /^(?:\d+[,;:)/–-]|\d{2,}\.)/u;

/** The first character that is more than punctuation: a letter, a digit, "§" or an atom. */
const NEXT_SIGN = new RegExp(`[\\p{L}\\p{N}§${ATOM}]`, 'u');
const NEXT_WORD = /^[^\p{L}\p{N}§]*(?<word>\p{L}[\p{L}\p{M}]*['’]?)(?<dot>\.)?/u;

export function goesOn(place: Place, rules: LanguageRules, glossary: ReadonlySet<string>): boolean {
  const { left, whole, right } = place;
  if (PUNCTUATION.test(right)) return true;
  if (QUOTATION_END.test(left) && REFERENCE.test(right)) return true;

  const abbreviation = /(?<!\.\s?\.)\.$/u.test(left)
    ? abbreviationAtEnd(place, rules, glossary)
    : undefined;
  const sign = NEXT_SIGN.exec(right)?.[0] ?? '';
  if (/\p{Ll}/u.test(sign)) {
    // "“Why?” she asked." and "Rn. 595 ff. mwN", but "pH" and "mRNA" may start a sentence.
    return abbreviation !== undefined || !/^\P{L}*\p{Ll}+\p{Lu}/u.test(right);
  }
  if ((whole && ENUMERATOR.test(left)) || ENUMERATOR_INSIDE.test(left)) return true;
  if (OMISSION.test(left)) return true;

  const next = nextWord(right, rules);
  if (closesParenthesis(left)) return !(next.starts && /\.\P{L}*$/u.test(left));
  if (ELLIPSIS.test(left)) {
    // A capital says little in German, where nouns have one.
    return rules.german !== undefined && next.word !== '' && !next.starts;
  }
  if (!left.endsWith('.')) return false;
  if (SHORT_NAME.test(left) && CLOSING_NUMBER.test(right)) return true;
  if (VOLUME_AND_REPORTER.test(left) && /^\d/u.test(right)) return true;
  if (abbreviation !== undefined) return abbreviationGoesOn(abbreviation, sign, next, rules);
  if (next.starts) return false;
  return initialGoesOn(left, sign, next, rules) || ordinalGoesOn(left, right, next, rules);
}

interface NextWord {
  readonly word: string;
  /** Followed by a dot, so that "A" in "J. A. Smith" is no article. */
  readonly dot: boolean;
  /** Capitalized only because a sentence starts. */
  readonly starts: boolean;
}

function nextWord(right: string, rules: LanguageRules): NextWord {
  const groups = NEXT_WORD.exec(right)?.groups;
  const word = groups?.['word'] ?? '';
  const dot = groups?.['dot'] !== undefined;
  return { word, dot, starts: !dot && rules.starters.has(word.toLowerCase().replace('’', "'")) };
}

const TERMINATOR = new RegExp(`[${TERMINATORS}]`, 'u');
const BEHIND_LAST_WORD = /(?<=^|[\p{L}\p{N}])[^\p{L}\p{N}]*$/u;

/** "Der (leider!) Eigentümer": the parenthesis opened inside the sentence, not in front of it. */
function closesParenthesis(left: string): boolean {
  const tail = BEHIND_LAST_WORD.exec(left)?.[0] ?? '';
  const terminator = tail.search(TERMINATOR);
  if (terminator < 0 || !/[)\]]/u.test(tail.slice(terminator))) return false;
  let depth = 0;
  for (let at = left.length - 1; at >= 0; at -= 1) {
    const char = left.charAt(at);
    if (char === ')' || char === ']') depth += 1;
    if (char === '(' || char === '[') {
      depth -= 1;
      if (depth === 0) return NEXT_SIGN.test(left.slice(0, at));
    }
  }
  return false;
}

/** Up to five parts, "i. V. m.", "av. J.-C."; the longest known abbreviation decides. */
const ABBREVIATION = /(?:(?<![\p{L}\p{M}])-?\p{L}[\p{L}\p{M}-]*\.\s?){1,5}$/u;

function abbreviationAtEnd(
  { left, whole }: Place,
  rules: LanguageRules,
  glossary: ReadonlySet<string>,
): AbbreviationKind | undefined {
  const parts = ABBREVIATION.exec(left.slice(-60))?.[0].match(/[^\s.]+\./gu) ?? [];
  for (let from = 0; from < parts.length; from += 1) {
    const entry = parts.slice(from).join('');
    if (glossary.has(entry)) return 'mayEnd';
    const kind = rules.abbreviations.get(entry);
    if (kind !== undefined) return kind;
    // "Vgl." only where the sentence starts, so that the name Max is not "max.".
    if (whole && withoutSpaces(left).replace(/^\P{L}+/u, '') === entry) {
      const lower = rules.abbreviations.get(entry.charAt(0).toLowerCase() + entry.slice(1));
      if (lower !== undefined) return lower;
    }
  }
  return undefined;
}

function abbreviationGoesOn(
  kind: AbbreviationKind,
  sign: string,
  next: NextWord,
  { german }: LanguageRules,
): boolean {
  switch (kind) {
    case 'joins':
      return true;
    case 'mayEnd':
      return !next.starts;
    case 'ends':
      // "§§ 812 ff. BGB" and "§§ 29 ff. Rn. 5", but "Rn. 12 ff. BGH NJW 2003, 100".
      if (german === undefined || !/\p{Lu}/u.test(sign)) return false;
      if (next.dot && german.pinpoints.has(next.word)) return true;
      return /\p{Lu}\p{L}*\p{Lu}/u.test(next.word) && !german.courts.has(next.word);
    case 'number':
      return !/\p{L}/u.test(sign) || /^(?:[IVXLC]+|\p{L})$/u.test(next.word);
  }
}

/**
 * "J. S. Bach", "h. M. verlangt" and "auf der S. 45", but "die Strafbarkeit des T.
 * Zueignungsabsicht …".
 */
function initialGoesOn(
  left: string,
  sign: string,
  next: NextWord,
  { german }: LanguageRules,
): boolean {
  if (!/(?<![\p{L}\p{M}\p{N}’'])\p{L}\.$/u.test(left)) return false;
  if (/\p{N}/u.test(sign)) return true;
  // "… die Bank des O. T wusste das.", but "der Ausweis des F. B. lag dort."
  if (/^\p{Lu}$/u.test(next.word)) return next.dot;
  const before = /(?<!\p{L})(?<word>\p{L}+)\s+\p{Lu}\.$/u.exec(left)?.groups?.['word'] ?? '';
  return german?.articles.has(before.toLowerCase()) !== true;
}

/**
 * "der 2. Senat", "3. 5. 2012" and "Wilhelm II. Kaiser", but "nach § 823. Rechtsfolge …" and "stieg
 * auf 6. 37 Proben …".
 */
function ordinalGoesOn(
  left: string,
  right: string,
  next: NextWord,
  { german }: LanguageRules,
): boolean {
  if (german === undefined) return false;
  if (/(?<!\p{L})[IVXLC]+\.$/u.test(left)) return true;
  const match = /(?<![\p{L}\p{N}.,/])(?:\d{1,2}\.\s?)?\d{1,3}\.$/u.exec(left);
  if (match === null) return false;
  if (german.counted.has(next.word) || /^\d{1,2}\./u.test(right)) return true;
  if (/\.\s?\d{1,2}\.$/u.test(match[0]) && /^\d{2,4}(?!\d)/u.test(right)) return true;
  const before =
    /(?<!\p{L})(?<word>\p{L}+)\s*$/u.exec(left.slice(0, match.index))?.groups?.['word'] ?? '';
  return german.articles.has(before.toLowerCase());
}
