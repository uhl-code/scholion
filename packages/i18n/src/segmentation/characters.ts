// Character classes that finding and judging a sentence end share, for use inside `[…]` of a
// regular expression with the flag `u`.

/** Stands for a citation, footnote, formula or cross-reference inside the text. */
export const ATOM = '\uFFFC';
/** The sentence terminators the rules judge themselves; all others are left to the engine. */
export const TERMINATORS = '.!?…‽';
export const CLOSERS = '\\p{Pe}\\p{Pf}\\p{Pi}"\'“‘';
/** A footnote marker directly behind the full stop belongs to the sentence. */
export const MARKERS = `${ATOM}\u00B9\u00B2\u00B3\u2070\u2074-\u2079`;
