// A text as runs of words with the same formatting: what the editor, the mirror and exports take.
import type { LoroText, Value } from 'loro-crdt';
import type { ZodType } from 'zod';
import { type Formatting, formatting } from '../schema/marks.ts';

export interface Run {
  readonly text: string;
  readonly marks: Formatting;
  /** Marks this version does not know, or whose value it does not understand; they stay. */
  readonly unknown: Readonly<Record<string, Value>>;
}

const known: ReadonlyMap<string, ZodType> = new Map(Object.entries(formatting));

/**
 * Loro hands out every mark anew for every run it is on, so a small file with many marks, or with a
 * long one on many runs, can fill the memory. Hence the text is read in short pieces, and only as
 * long as its formatting stays within what an author could have given it.
 */
const PIECE = 64;
const costLimit = (length: number): number => 100_000 + 100 * length;

/** The runs, and whether all formatting is in them; the words always are. */
export function readRuns(text: LoroText): { runs: readonly Run[]; isWhole: boolean } {
  const words = text.toString();
  const runs: Run[] = [];
  let left = costLimit(words.length);
  for (let from = 0; from < words.length;) {
    let to = Math.min(from + PIECE, words.length);
    // Loro refuses to cut a character in two.
    if (/^[\uD800-\uDBFF][\uDC00-\uDFFF]$/.test(words.slice(to - 1, to + 1))) to += 1;
    const piece = text.sliceDelta(from, to);
    for (const { attributes = {} } of piece) {
      for (const value of Object.values(attributes)) {
        left -= 10 + sizeOf(value, left);
      }
    }
    if (left < 0) {
      runs.push({ text: words.slice(from), marks: {}, unknown: {} });
      return { runs, isWhole: false };
    }
    for (const { insert = '', attributes = {} } of piece) {
      const run = runFrom(insert, attributes);
      const last = runs.at(-1);
      // A run can go on in the next piece.
      if (last !== undefined && isSame([last.marks, last.unknown], [run.marks, run.unknown])) {
        runs[runs.length - 1] = { ...last, text: last.text + insert };
      } else {
        runs.push(run);
      }
    }
    from = to;
  }
  return { runs, isWhole: true };
}

function runFrom(text: string, attributes: Record<string, Value>): Run {
  const marks: [string, unknown][] = [];
  const unknown: [string, Value][] = [];
  for (const [name, value] of Object.entries(attributes)) {
    const read = known.get(name)?.safeParse(value);
    if (read?.success === true) marks.push([name, read.data]);
    else unknown.push([name, value]);
  }
  return { text, marks: Object.fromEntries(marks), unknown: Object.fromEntries(unknown) };
}

/** About how many characters a value holds, counted no further than `limit`; without recursion. */
function sizeOf(value: unknown, limit: number): number {
  let size = 0;
  const next = [value];
  while (next.length > 0 && size <= limit) {
    const at = next.pop();
    size += typeof at === 'string' ? at.length : 1;
    if (ArrayBuffer.isView(at)) size += at.byteLength;
    else if (typeof at === 'object' && at !== null) {
      for (const [name, inner] of Object.entries(at)) {
        size += name.length;
        next.push(inner);
      }
    }
  }
  return size;
}

/** Whether two values say the same, whatever the order of their fields; without recursion. */
function isSame(first: unknown, second: unknown): boolean {
  const next = [[first, second]];
  for (let pair = next.pop(); pair !== undefined; pair = next.pop()) {
    const [a, b] = pair;
    if (Object.is(a, b)) continue;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
    const [fields, others] = [Object.entries(a), new Map<string, unknown>(Object.entries(b))];
    if (fields.length !== others.size || Array.isArray(a) !== Array.isArray(b)) return false;
    for (const [name, inner] of fields) {
      if (!others.has(name)) return false;
      next.push([inner, others.get(name)]);
    }
  }
  return true;
}
