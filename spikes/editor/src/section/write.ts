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
  isMarkOf,
  isRecord,
  type NameMark,
  offsetAt,
  ownMark,
  PARAGRAPH,
  readAttributes,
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

/** What Loro gets for the attributes of new characters. */
const stored = (attributes: Attributes, nameMark: NameMark): Attributes =>
  Object.fromEntries(
    Object.entries(attributes).map(([name, value]) => [
      name === PARAGRAPH || name === ATOM ? nameMark(name) : name,
      value,
    ]),
  );
const typeOf = (atom: Value | undefined): Value | undefined =>
  isRecord(atom) ? atom['type'] : undefined;

/**
 * The attributes of an atom that changed. Of the same type it is the one that stood there, with
 * everything a newer version gave it.
 */
function replaced(text: LoroText, offset: number, was: Run, run: Run): Attributes {
  const type = typeOf(run.attributes[ATOM]);
  if (type === undefined || typeOf(was.attributes[ATOM]) !== type) return run.attributes;
  const { [ATOM]: atom, ...old } = readAttributes(attributesAt(text, offset));
  const unknown = Object.entries(old).filter(([name]) => !isKnownMark(name));
  return {
    ...Object.fromEntries(unknown),
    ...run.attributes,
    [ATOM]: { ...(atom as object), ...(run.attributes[ATOM] as object) },
  };
}

/** Gives a line feed the attributes of a paragraph, or takes them away; unknown ones stay. */
function formatParagraph(
  text: LoroText,
  offset: number,
  value: Value | undefined,
  nameMark: NameMark,
): void {
  const range = { start: offset, end: offset + 1 };
  const before = attributesAt(text, offset);
  const own = ownMark(before, PARAGRAPH);
  if (value !== undefined)
    text.mark(range, own ?? nameMark(PARAGRAPH), {
      ...(own === undefined ? {} : (before[own] as object)),
      ...(value as object),
    });
  else
    for (const name of Object.keys(before)) if (isMarkOf(PARAGRAPH, name)) text.unmark(range, name);
}

/** Gives the characters from `offset` on the attributes of `after`; all but atoms stay the same. */
function format(
  text: LoroText,
  offset: number,
  before: readonly Run[],
  after: readonly Run[],
  nameMark: NameMark,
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
            {
              insert: run.insert,
              attributes: stored(replaced(text, position, was, run), nameMark),
            },
            { delete: length },
          ]);
          break;
        }
        if (key === PARAGRAPH) formatParagraph(text, position, value, nameMark);
        else if (value === undefined) text.unmark(range, key);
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

function replace(
  text: LoroText,
  before: Node,
  after: Node,
  range: Range,
  nameMark: NameMark,
): void {
  const offset = offsetAt(before, range.oldStart);
  const old = runsBetween(before, range.oldStart, range.oldEnd);
  const fresh = runsBetween(after, range.newStart, range.newEnd);
  if (charactersOf(old) === charactersOf(fresh)) {
    format(text, offset, old, fresh, nameMark);
    return;
  }
  const length = lengthOf(old);
  const unknown = fresh.length > 0 ? unknownAround(text, offset, offset + length) : {};
  text.applyDelta([
    ...(offset > 0 ? [{ retain: offset }] : []),
    ...fresh.map(({ insert, attributes }) => ({
      insert,
      attributes: { ...unknown, ...stored(attributes, nameMark) },
    })),
    ...(length > 0 ? [{ delete: length }] : []),
  ]);
}

/** Gives the bare first paragraph its line feed, before anything else is written. */
export function startParagraph(text: LoroText, doc: Node, nameMark: NameMark): void {
  const [first] = runsBetween(doc, 0, 1);
  if (first)
    text.applyDelta([{ insert: first.insert, attributes: stored(first.attributes, nameMark) }]);
}

/** Writes what a transaction did; the text and `tr.before` say the same, with no bare paragraph. */
export function writeTransaction(text: LoroText, tr: Transaction, nameMark: NameMark): void {
  tr.steps.forEach((step, index) => {
    const before = tr.docs[index] ?? tr.before;
    const after = tr.docs[index + 1] ?? tr.doc;
    const ranges = rangesOf(step.getMap());
    // From the back, so that the offsets in front stay those of `before`.
    for (const range of ranges.toReversed()) replace(text, before, after, range, nameMark);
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
      nameMark,
    );
  });
}
