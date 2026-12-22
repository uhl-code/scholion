// Character classes that finding and judging a sentence end share, for use inside `[…]` of a
// regular expression with the flag `u`.

/** Stands for a citation, footnote, formula or cross-reference inside the text. */
export const ATOM = '\uFFFC';
/** The sentence terminators the rules judge themselves; all others are left to the engine. */
export const TERMINATORS = '.!?…‽';
export const CLOSERS = '\\p{Pe}\\p{Pf}\\p{Pi}"\'“‘';
/**
 * A letter, digit or accent beyond U+FFFF, as in "𝑥" or "𝟏", becomes one below it of the same kind
 * that no rule knows. Safari on the iPad does not see such a character when an expression looks
 * back at it (`(?<!\p{L})`), so it read "𝑥z. B." as "z. B." and split texts as no other browser
 * does. For text that is judged only: its length changes.
 */
export const withoutAstralLetters = (text: string): string =>
  text.replace(/[\u{10000}-\u{10FFFF}]/gu, (char) => {
    if (/\p{Ll}/u.test(char)) return 'ж';
    if (/\p{Lu}/u.test(char)) return 'Ж';
    if (/\p{L}/u.test(char)) return 'ª';
    if (/\p{N}/u.test(char)) return '½';
    return /\p{M}/u.test(char) ? '\u0301' : char;
  });

/** A footnote marker directly behind the full stop belongs to the sentence. */
export const MARKERS = `${ATOM}\u00B9\u00B2\u00B3\u2070\u2074-\u2079`;
