// From the editor to Loro (M00-11k): each step of a transaction becomes the insertion and deletion
// of the characters it touched, never a difference between two texts. So a character the author did
// not touch stays the same one for Loro, and with it the sentence anchors on it and what another
// device writes next to it.
import type { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import type { StepMap } from '@tiptap/pm/transform';
import type { LoroText, Value } from 'loro-crdt/web';
import {
  ATOM,
  type Attributes,
  attributesAt,
  isKnownMark,
  isRecord,
  offsetAt,
  PARAGRAPH,
  type Run,
  runsBetween,
} from './text.ts';

interface Range {
  readonly oldStart: number;
  readonly oldEnd: number;
  readonly newStart: number;
  readonly newEnd: number;
}

function rangesOf(map: StepMap): Range[] {
  const ranges: Range[] = [];
  map.forEach((oldStart, oldEnd, newStart, newEnd) => {
    ranges.push({ oldStart, oldEnd, newStart, newEnd });
  });
  return ranges;
}

const lengthOf = (runs: readonly Run[]): number =>
  runs.reduce((length, { insert }) => length + insert.length, 0);
const charactersOf = (runs: readonly Run[]): string => runs.map(({ insert }) => insert).join('');
const isSame = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** A paragraph keeps the attributes that this version does not know. */
const merged = (text: LoroText, offset: number, value: Value): Value => ({
  ...(attributesAt(text, offset)[PARAGRAPH] as object),
  ...(value as object),
});
const typeOf = (atom: Value | undefined): Value | undefined =>
  isRecord(atom) ? atom['type'] : undefined;

/**
 * The attributes of an atom that changed. Of the same type it is the one that stood there, with
 * everything a newer version gave it.
 */
function replaced(text: LoroText, offset: number, was: Run, run: Run): Attributes {
  const type = typeOf(run.attributes[ATOM]);
  if (type === undefined || typeOf(was.attributes[ATOM]) !== type) return run.attributes;
  const stored = attributesAt(text, offset);
  const unknown = Object.entries(stored).filter(([key]) => !(key in was.attributes));
  return {
    ...Object.fromEntries(unknown),
    ...run.attributes,
    [ATOM]: { ...(stored[ATOM] as object), ...(run.attributes[ATOM] as object) },
  };
}

/** Gives the characters from `offset` on the attributes of `after`; all but atoms stay the same. */
function format(
  text: LoroText,
  offset: number,
  before: readonly Run[],
  after: readonly Run[],
): void {
  const old = [...before];
  let position = offset;
  for (const run of after) {
    let left = run.insert.length;
    while (left > 0) {
      const was = old[0];
      if (was === undefined) return;
      const length = Math.min(left, was.insert.length);
      const range = { start: position, end: position + length };
      for (const key of new Set([...Object.keys(was.attributes), ...Object.keys(run.attributes)])) {
        const value = run.attributes[key];
        if (isSame(value, was.attributes[key])) continue;
        if (key === ATOM) {
          text.applyDelta([
            ...(position > 0 ? [{ retain: position }] : []),
            { insert: run.insert, attributes: replaced(text, position, was, run) },
            { delete: length },
          ]);
          break;
        }
        if (value === undefined) text.unmark(range, key);
        else if (key === PARAGRAPH) text.mark(range, key, merged(text, position, value));
        else text.mark(range, key, value);
      }
      position += length;
      left -= length;
      if (length === was.insert.length) old.shift();
      else old[0] = { ...was, insert: was.insert.slice(length) };
    }
  }
}

/**
 * The marks of a newer version that the characters on both sides of a place share. What is typed
 * between them gets them too, or typing would tear a hole into, say, a comment.
 */
function unknownAround(text: LoroText, start: number, end: number): Attributes {
  if (start === 0 || end >= text.length) return {};
  // Loro reads whole characters only, and `slice` says how long the ones here are.
  const left = text.slice(start - 1, start).length;
  const right = text.slice(end, end + 1) === '' ? 2 : 1;
  const before = text.sliceDelta(start - left, start)[0]?.attributes ?? {};
  const after = text.sliceDelta(end, end + right)[0]?.attributes ?? {};
  return Object.fromEntries(
    Object.entries(before).filter(([key, value]) => !isKnownMark(key) && isSame(value, after[key])),
  );
}

function replace(text: LoroText, before: Node, after: Node, range: Range): void {
  const offset = offsetAt(before, range.oldStart);
  const old = runsBetween(before, range.oldStart, range.oldEnd);
  const fresh = runsBetween(after, range.newStart, range.newEnd);
  if (charactersOf(old) === charactersOf(fresh)) {
    format(text, offset, old, fresh);
    return;
  }
  const length = lengthOf(old);
  const unknown = fresh.length > 0 ? unknownAround(text, offset, offset + length) : {};
  text.applyDelta([
    ...(offset > 0 ? [{ retain: offset }] : []),
    ...fresh.map(({ insert, attributes }) => ({
      insert,
      attributes: { ...unknown, ...attributes },
    })),
    ...(length > 0 ? [{ delete: length }] : []),
  ]);
}

/** Gives the bare first paragraph its line feed, before anything else is written. */
export function startParagraph(text: LoroText, doc: Node): void {
  const [first] = runsBetween(doc, 0, 1);
  if (first) text.applyDelta([first]);
}

/** Writes what a transaction did; the text and `tr.before` say the same, with no bare paragraph. */
export function writeTransaction(text: LoroText, tr: Transaction): void {
  tr.steps.forEach((step, index) => {
    const before = tr.docs[index] ?? tr.before;
    const after = tr.docs[index + 1] ?? tr.doc;
    const ranges = rangesOf(step.getMap());
    // From the back, so that the offsets in front stay those of `before`.
    for (const range of ranges.toReversed()) replace(text, before, after, range);
    if (ranges.length > 0) return;
    // Marks and attributes: nothing moves.
    const start = before.content.findDiffStart(after.content);
    const end = before.content.findDiffEnd(after.content);
    if (start === null || end === null) return;
    const to = Math.max(start + 1, end.a);
    format(
      text,
      offsetAt(before, start),
      runsBetween(before, start, to),
      runsBetween(after, start, to),
    );
  });
}
