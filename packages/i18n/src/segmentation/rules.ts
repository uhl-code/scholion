// What a language adds to the general rules of segment.ts (docs/tech/versioning.md#sentence-segmentation).

/**
 * How an abbreviation behaves where a new sentence could start:
 *
 * - `joins`: never ends a sentence ("vgl.", "e.g.").
 * - `mayEnd`: goes on, unless the next word is one that is capitalized only at the start of a
 *   sentence ("u. a.", "et al.").
 * - `ends`: ends the sentence, unless what follows plainly continues it ("usw.", "§§ 812 ff. BGB").
 * - `number`: an abbreviation only in front of a number, otherwise a word ("Art. 5", but "dieser
 *   Art.").
 */
export type AbbreviationKind = 'joins' | 'mayEnd' | 'ends' | 'number';

export interface LanguageRules {
  /** Written with their dots and without spaces: "z.B." also stands for "z. B.". */
  readonly abbreviations: ReadonlyMap<string, AbbreviationKind>;
  /** Lower case; words that are capitalized only at the start of a sentence. */
  readonly starters: ReadonlySet<string>;
  /** German only: ordinals carry a dot, nouns a capital, and parties are called T and O. */
  readonly german?: {
    /** Nouns and months an ordinal counts, also without an article: "5. Aufl.", "3. Mai". */
    readonly counted: ReadonlySet<string>;
    /** Lower case; a number after one of these is an ordinal, a capital letter a party. */
    readonly articles: ReadonlySet<string>;
    /** Courts, which start a new reference, unlike the statute in "§§ 812 ff. BGB". */
    readonly courts: ReadonlySet<string>;
    /** Abbreviations, without their dot, that narrow a reference down: "§§ 29 ff. Rn. 5". */
    readonly pinpoints: ReadonlySet<string>;
  };
}

/** "z. B." and "z.B." are one abbreviation. */
export const withoutSpaces = (entry: string): string => entry.replace(/\s+/gu, '');

/** A set from a list written as one string, so that the lists stay readable. */
export const words = (list: string): ReadonlySet<string> => new Set(list.match(/\S+/gu));

export function abbreviations(
  lists: Readonly<Record<AbbreviationKind, string>>,
): ReadonlyMap<string, AbbreviationKind> {
  const known = new Map<string, AbbreviationKind>();
  for (const kind of ['joins', 'mayEnd', 'ends', 'number'] as const) {
    for (const entry of words(lists[kind])) {
      if (known.has(entry)) throw new Error(`"${entry}" is in two lists of abbreviations.`);
      known.set(entry, kind);
    }
  }
  return known;
}
