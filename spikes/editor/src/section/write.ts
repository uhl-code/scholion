// From the editor to Loro (M00-11k): each step of a transaction becomes the insertion and deletion
// of the characters it touched, never a difference between two texts. So a character the author did
// not touch stays the same one for Loro, and with it the sentence anchors on it and what another
// device writes next to it.
import type { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import type { LoroText, Value } from 'loro-crdt/web';
import { changesOf, docAt, groupsBefore, type Range, rangesOf, wordsBetween } from './changes.ts';
import {
  type Attributes,
  isRecord,
  isSame,
  isSameIn,
  lineValue,
  offsetAt,
  shownValue,
} from './lines.ts';
import {
  ATOM,
  attributesAt,
  isKnownMark,
  isMarkOf,
  type NameMark,
  ownMark,
  PARAGRAPH,
  PARAGRAPH_CHARACTER,
  readAttributes,
  type Run,
  runsBetween,
} from './text.ts';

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

/** Nested deeper, Loro can read a value but not write it again. */
const MAX_NESTING = 1000;
function isWritable(value: Value): boolean {
  let level: Value[] = [value];
  for (let depth = 0; level.length > 0; depth += 1) {
    if (depth === MAX_NESTING) return false;
    level = level.flatMap((inner) =>
      typeof inner === 'object' && inner !== null ? (Object.values(inner) as Value[]) : [],
    );
  }
  return true;
}
/** What cannot be written is not drawn either (lines.ts). */
const writable = (entry: Value): Value => (isWritable(entry) ? entry : null);

/**
 * What a line stands in now. An entry of which the editor says the same as before stays as Loro has
 * it, and so do the levels too deep to be drawn. `before` tells which entry each one was: those that
 * are not shown all look the same.
 */
function placeOf(
  stored: Value | undefined,
  was: Value | undefined,
  is: Value | undefined,
  before: readonly (number | undefined)[],
): Value | undefined {
  if (!Array.isArray(stored) || !Array.isArray(was) || !Array.isArray(is)) return is;
  let next = 0;
  const place = is.map((entry: Value, index) => {
    // One the change made, such as the second part of a group: the next that says the same.
    const old = before[index] ?? was.findIndex((said, at) => at >= next && isSame(said, entry));
    next = Math.max(next, old + 1);
    return isSame(was[old], entry) ? writable(stored[old] ?? null) : entry;
  });
  return is.length === was.length ? [...place, ...stored.slice(was.length).map(writable)] : place;
}

/**
 * Gives a line feed the attributes of a paragraph or another block, or takes them away. Where the
 * editor says the same as before (`was`), Loro keeps what it has: a newer version may have said more
 * there than this one shows. `before` is for what it stands in (`placeOf`).
 */
function formatParagraph(
  text: LoroText,
  offset: number,
  was: Value | undefined,
  value: Value | undefined,
  nameMark: NameMark,
  before: readonly (number | undefined)[] = [],
): void {
  const range = { start: offset, end: offset + 1 };
  const told = attributesAt(text, offset);
  const own = ownMark(told, PARAGRAPH);
  if (isRecord(value)) {
    const known = isRecord(was) ? was : {};
    const old = Object.entries(own === undefined ? {} : (told[own] as Attributes));
    const kept = old.filter(
      ([name, stays]) => isSame(known[name], value[name]) && isWritable(stays),
    );
    const place = placeOf(Object.fromEntries(old)['in'], known['in'], value['in'], before);
    text.mark(range, own ?? nameMark(PARAGRAPH), {
      ...value,
      ...Object.fromEntries(kept),
      ...(place === undefined ? {} : { in: place }),
    });
  } else
    for (const name of Object.keys(told)) if (isMarkOf(PARAGRAPH, name)) text.unmark(range, name);
}

/**
 * Gives the characters from `offset` on the attributes of `after`; all but atoms stay the same. What
 * a line says comes last (`writeLines`).
 */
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
        if (key === PARAGRAPH || isSame(value, was.attributes[key])) continue;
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
        if (value === undefined) text.unmark(range, key);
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
  const old = wordsBetween(before, range.oldStart, range.oldEnd);
  const isKept = old === wordsBetween(after, range.newStart, range.newEnd);
  if (isKept && old.replaceAll(PARAGRAPH_CHARACTER, '') === '') return;
  const offset = offsetAt(before, range.oldStart);
  const fresh = runsBetween(after, range.newStart, range.newEnd);
  if (isKept) {
    format(text, offset, runsBetween(before, range.oldStart, range.oldEnd), fresh, nameMark);
    return;
  }
  const { length } = old;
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

/**
 * Tells the lines what they are and what they stand in now, each once and after all steps: to take a
 * list of 300 items apart is 300 steps, and a column goes in as many as it has cells. A list put
 * around lines touches none of their characters. And the line that now comes first in a group has to
 * say of it what the editor shows, which until now only the lines before it may have said.
 */
function writeLines(text: LoroText, tr: Transaction, nameMark: NameMark): void {
  for (const { pos, offset, old } of changesOf(tr).lines) {
    const is = lineValue(tr.doc, pos);
    if (old !== undefined) {
      const was = lineValue(tr.before, old);
      if (!isSame(was, is)) {
        const isHidden = Array.isArray(was['in']) && was['in'].includes(null);
        const before = isHidden ? groupsBefore(tr, pos, old) : [];
        formatParagraph(text, offset, was, is, nameMark, before);
      }
      const $pos = tr.doc.resolve(pos);
      if ($pos.depth === 0 || $pos.parentOffset > 0) continue;
      // What the only step put there says what it should.
    } else if (tr.steps.length === 1) continue;
    const isTold = old === undefined ? isSame : isSameIn;
    const told = readAttributes(attributesAt(text, offset))[PARAGRAPH];
    if (!isRecord(told) || isTold(told, is)) continue;
    const shown = shownValue(tr.doc.type.schema, told);
    if (!isTold(shown, is)) formatParagraph(text, offset, shown, is, nameMark);
  }
}

/** Gives the bare first paragraph its line feed, before anything else is written. */
export function startParagraph(text: LoroText, doc: Node, nameMark: NameMark): void {
  const [first] = runsBetween(doc, 0, 1);
  if (first)
    text.applyDelta([{ insert: first.insert, attributes: stored(first.attributes, nameMark) }]);
}

/** Writes what a transaction did; the text and `tr.before` say the same, with no bare paragraph. */
export function writeTransaction(text: LoroText, tr: Transaction, nameMark: NameMark): void {
  for (const [step, map] of tr.mapping.maps.entries()) {
    const [before, after] = [docAt(tr, step), docAt(tr, step + 1)];
    const ranges = rangesOf(map);
    // From the back, so that the offsets in front stay those of `before`.
    for (const range of ranges.toReversed()) replace(text, before, after, range, nameMark);
    if (ranges.length > 0) continue;
    // Marks and attributes: nothing moves.
    const start = before.content.findDiffStart(after.content);
    const end = before.content.findDiffEnd(after.content);
    if (start === null || end === null) continue;
    const to = Math.max(start + 1, end.a);
    if (wordsBetween(before, start, to).replaceAll(PARAGRAPH_CHARACTER, '') === '') continue;
    format(
      text,
      offsetAt(before, start),
      runsBetween(before, start, to),
      runsBetween(after, start, to),
      nameMark,
    );
  }
  writeLines(text, tr, nameMark);
}
