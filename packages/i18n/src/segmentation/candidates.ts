// Every place in a text where a sentence could end.
//
// `Intl.Segmenter` knows these places, but each browser engine brings its own version of the
// Unicode data: WebKit still ends a sentence between "ff." and ";" (Unicode before 16), and none
// ends one in front of a number or a formula that a lower-case word follows ("… rose to 6. 37
// samples …"). So the terminators of Latin, Greek and Cyrillic text are found here, the same way
// everywhere, and the engine adds only line breaks and terminators this file does not know, such as
// "。".
//
// The text may be hostile, of any length: every expression here takes time in proportion to it.
import { CLOSERS, MARKERS, TERMINATORS } from './characters.ts';

export interface Candidate {
  /** Behind the terminator, what closes the sentence, and white space. */
  readonly end: number;
  /** A line break ends a sentence whatever stands around it. */
  readonly line: boolean;
}

/**
 * ". . ." is one terminator. Bounded, because on a million dots WebKit gave up without an error and
 * the other engines ran out of stack; `goesOn` joins what follows.
 */
const TERMINATED = new RegExp(
  `[${TERMINATORS}](?:\\s?[${TERMINATORS}]){0,1000}[${CLOSERS}${MARKERS}]*\\s*`,
  'gu',
);
/** "« Oui. »" and "‘Yes.’ ”": a space in front of the closing mark. */
const SPACED_CLOSER = new RegExp(`[»”][${CLOSERS}${MARKERS}]*\\s*`, 'uy');
/** Looks back from the end: searching forward would try every one of 10,000 line breaks. */
const LINE_BREAK = /$(?<=[\n\r\u0085\u2028\u2029]\s*)/u;
const WHITE_SPACE = /\s*/uy;
const JUDGED_HERE = new RegExp(`[${TERMINATORS}][${CLOSERS}${MARKERS}(\\[{\\s]*$`, 'u');

export function candidates(text: string, segmenter: Intl.Segmenter): Candidate[] {
  const found = new Map<number, Candidate>();
  const add = (end: number, line: boolean): void => {
    found.set(end, { end, line: line || found.get(end)?.line === true });
  };
  const quotation = new OpenQuotations(text);
  for (const { 0: match, index } of text.matchAll(TERMINATED)) {
    let end = index + match.length;
    SPACED_CLOSER.lastIndex = end;
    const closer = quotation.isOpenAt(end) ? SPACED_CLOSER.exec(text)?.[0] : undefined;
    end += closer?.length ?? 0;
    const spaced = /\s$/u.test(closer ?? match);
    // Without a space only behind more than a full stop: "kam!Sie", "kam.“Sie", "kam.¹Sie", but
    // not "Abs.1", "3.14" or "example.org".
    const joined = !match.endsWith('.') && /^\p{Lu}/u.test(text.slice(end, end + 2));
    if (spaced || joined) add(end, LINE_BREAK.test(text.slice(index, end)));
  }
  let covered = 0;
  for (const { index, segment } of segmenter.segment(text)) {
    const end = index + segment.length;
    // Of several line breaks in a row the first one takes the others along.
    if (end <= covered) continue;
    const line = LINE_BREAK.test(segment);
    if (!line && JUDGED_HERE.test(segment)) continue;
    WHITE_SPACE.lastIndex = end;
    covered = end + (WHITE_SPACE.exec(text)?.[0].length ?? 0);
    add(covered, line);
  }
  return [...found.values()].sort((a, b) => a.end - b.end);
}

/**
 * Whether a closing mark still has its opening one to close. Counted, because » closes a French
 * quotation and opens a German one. Asked for ascending places, so the text is read once.
 */
class OpenQuotations {
  readonly #text: string;
  readonly #open = new Map([
    ['»', 0],
    ['”', 0],
  ]);
  #read = 0;

  constructor(text: string) {
    this.#text = text;
  }

  isOpenAt(end: number): boolean {
    for (; this.#read < end; this.#read += 1) {
      const char = this.#text.charAt(this.#read);
      const closing = char === '«' ? '»' : char === '“' ? '”' : char;
      const open = this.#open.get(closing);
      if (open !== undefined) this.#open.set(closing, open + (closing === char ? -1 : 1));
    }
    return (this.#open.get(this.#text.charAt(end)) ?? 0) > 0;
  }
}
