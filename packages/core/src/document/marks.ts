// How the marks of every text in a project grow (docs/tech/data-model.md#prose-in-loro). Loro
// refuses to write a mark without such a rule, and a rule counts only for what is written here.
import type { LoroDoc } from 'loro-crdt';

interface Growth {
  readonly expand: 'after' | 'none';
}

/** Formatting goes on with what is typed at its end. */
const GROWS: Growth = { expand: 'after' };
/** What belongs to exactly these characters stays with them. */
const STAYS: Growth = { expand: 'none' };

/** The part of a mark's name in front of the colon, as Loro looks it up. */
export const MARKS = {
  bold: GROWS,
  italic: GROWS,
  underline: GROWS,
  strike: GROWS,
  code: GROWS,
  highlight: GROWS,
  sub: GROWS,
  sup: GROWS,
  smallCaps: GROWS,
  lang: GROWS,
  link: STAYS,
  // Of a line feed that starts a block.
  line: STAYS,
  kind: STAYS,
  in: STAYS,
  lineLang: STAYS,
  from: STAYS,
  // Of a U+FFFC that stands for a citation, a footnote, a formula and the like.
  atom: STAYS,
} as const satisfies Readonly<Record<string, Growth>>;

/** For every document before anything reads or writes, the same on every device. */
export function configureMarks(doc: LoroDoc): void {
  doc.configTextStyle(MARKS);
  // For the marks of a newer version, when a text that carries them is written again.
  doc.configDefaultTextStyle(STAYS);
}
