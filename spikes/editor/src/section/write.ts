// From the editor to Loro (M00-11k): each step of a transaction becomes the insertion and deletion
// of the characters it touched, never a difference between two texts. So a character the author did
// not touch stays the same one for Loro, and with it the sentence anchors on it and what another
// device writes next to it.
import type { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { Mapping, type StepMap } from '@tiptap/pm/transform';
import type { LoroText, Value } from 'loro-crdt/web';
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
 * it, and so do the levels too deep to be drawn.
 */
function placeOf(
  stored: Value | undefined,
  was: Value | undefined,
  is: Value | undefined,
): Value | undefined {
  if (!Array.isArray(stored) || !Array.isArray(was) || !Array.isArray(is)) return is;
  // As many as before: each in its place, as where some get a name.
  if (is.length === was.length)
    return stored.map((entry: Value, index) =>
      isSame(was[index], is[index]) ? writable(entry) : (is[index] ?? null),
    );
  const most = Math.min(was.length, is.length);
  let [front, back] = [0, 0];
  while (front < most && isSame(was[front], is[front])) front += 1;
  while (front + back < most && isSame(was.at(-1 - back), is.at(-1 - back))) back += 1;
  return [
    ...stored.slice(0, front).map(writable),
    ...is.slice(front, is.length - back),
    ...stored.slice(was.length - back, was.length).map(writable),
  ];
}

/**
 * Gives a line feed the attributes of a paragraph or another block, or takes them away. Where the
 * editor says the same as before (`was`), Loro keeps what it has: a newer version may have said more
 * there than this one shows. `between` is what the line stood in meanwhile (`placeLines`).
 */
function formatParagraph(
  text: LoroText,
  offset: number,
  was: Value | undefined,
  value: Value | undefined,
  nameMark: NameMark,
  between: readonly (Value | undefined)[] = [],
): void {
  const range = { start: offset, end: offset + 1 };
  const before = attributesAt(text, offset);
  const own = ownMark(before, PARAGRAPH);
  if (isRecord(value)) {
    const known = isRecord(was) ? was : {};
    const old = Object.entries(own === undefined ? {} : (before[own] as Attributes));
    const kept = old.filter(
      ([name, stays]) => isSame(known[name], value[name]) && isWritable(stays),
    );
    let [place, last] = [Object.fromEntries(old)['in'], known['in']];
    for (const next of [...between, value['in']]) {
      place = placeOf(place, last, next);
      last = next;
    }
    text.mark(range, own ?? nameMark(PARAGRAPH), {
      ...value,
      ...Object.fromEntries(kept),
      ...(place === undefined ? {} : { in: place }),
    });
  } else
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
        if (key === PARAGRAPH)
          formatParagraph(text, position, was.attributes[key], value, nameMark);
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

/** The first line that starts at `from` or behind it. */
function lineFrom(doc: Node, from: number): number | undefined {
  let found: number | undefined;
  doc.nodesBetween(Math.min(from, doc.content.size), doc.content.size, (node, pos) => {
    if (found === undefined && node.isTextblock && pos >= from) found = pos;
    return found === undefined && !node.isTextblock;
  });
  return found;
}

/** The lines from the first place where two documents differ to the last, and the one behind. */
export function linesBetween(before: Node, after: Node): number[] {
  const start = before.content.findDiffStart(after.content);
  const end = before.content.findDiffEnd(after.content);
  if (start === null || end === null) return [];
  const to = Math.min(Math.max(start + 1, end.b), after.content.size);
  const lines: number[] = [];
  after.nodesBetween(start, to, (node, pos) => {
    if (node.isTextblock) lines.push(pos);
    return !node.isTextblock;
  });
  const next = lineFrom(after, Math.max(to, (lines.at(-1) ?? -1) + 1));
  return next === undefined ? lines : [...lines, next];
}

/**
 * What a line stood in after each of several steps but the last. An entry that is not shown is told
 * from its neighbours only by its place (`placeOf`), which each step may move; few lines have one.
 */
function placesBetween(
  docs: readonly Node[],
  maps: readonly StepMap[],
  position: number,
): (Value | undefined)[] {
  const places: (Value | undefined)[] = [];
  let pos = position;
  for (let index = maps.length - 1; index > 0; index -= 1) {
    pos = maps[index]?.invert().map(pos) ?? pos;
    const doc = docs[index];
    if (doc) places.unshift(lineValue(doc, pos)['in']);
  }
  return places;
}

/**
 * Tells the lines that steps left alone what they stand in now: a list put around them, or an item
 * moved into another, touches none of their characters. And the one that now comes first in a group
 * has to say of it what the editor shows, which until now only the lines before it may have said.
 * `docs` are the documents before the steps and after each.
 */
function placeLines(
  text: LoroText,
  docs: readonly [Node, ...Node[]],
  maps: readonly StepMap[],
  nameMark: NameMark,
): void {
  const [before] = docs;
  const after = docs.at(-1) ?? before;
  const back = new Mapping(maps).invert();
  // What one step made is written. Several in a row make no lines.
  const fresh = maps.length === 1 ? maps.flatMap(rangesOf) : [];
  for (const pos of linesBetween(before, after)) {
    if (fresh.some(({ newStart, newEnd }) => pos >= newStart && pos < newEnd)) continue;
    const [was, is] = [lineValue(before, back.map(pos)), lineValue(after, pos)];
    const offset = offsetAt(after, pos);
    if (!isSame(was, is)) {
      const isHidden = Array.isArray(was['in']) && was['in'].includes(null);
      const between = isHidden ? placesBetween(docs, maps, pos) : [];
      formatParagraph(text, offset, was, is, nameMark, between);
    }
    const $pos = after.resolve(pos);
    if ($pos.depth === 0 || $pos.parentOffset > 0) continue;
    const stored = readAttributes(attributesAt(text, offset))[PARAGRAPH];
    if (!isRecord(stored) || isSameIn(stored, is)) continue;
    const shown = shownValue(after.type.schema, stored);
    if (!isSameIn(shown, is)) formatParagraph(text, offset, shown, is, nameMark);
  }
}

/** Gives the bare first paragraph its line feed, before anything else is written. */
export function startParagraph(text: LoroText, doc: Node, nameMark: NameMark): void {
  const [first] = runsBetween(doc, 0, 1);
  if (first)
    text.applyDelta([{ insert: first.insert, attributes: stored(first.attributes, nameMark) }]);
}

/** Whether a step only put something around lines, took it away or joined it, and touched no word. */
const isAround = (before: Node, after: Node, ranges: readonly Range[]): boolean =>
  ranges.every(
    ({ oldStart, oldEnd, newStart, newEnd }) =>
      runsBetween(before, oldStart, oldEnd).length === 0 &&
      runsBetween(after, newStart, newEnd).length === 0,
  );

/** Writes what a transaction did; the text and `tr.before` say the same, with no bare paragraph. */
export function writeTransaction(text: LoroText, tr: Transaction, nameMark: NameMark): void {
  const docAt = (index: number): Node => tr.docs[index] ?? tr.doc;
  const moves = tr.steps.map((step) => rangesOf(step.getMap()));
  /** The last of the steps in a row, from `index` on, that are like it. */
  const lastOf = (index: number, isLike: (ranges: readonly Range[], at: number) => boolean) => {
    let last = index;
    for (; last + 1 < moves.length; last += 1) if (!isLike(moves[last + 1] ?? [], last + 1)) break;
    return last;
  };
  const isMove = (ranges: readonly Range[], at: number): boolean =>
    ranges.length > 0 && isAround(docAt(at), docAt(at + 1), ranges);
  for (let index = 0; index < moves.length; index += 1) {
    const before = docAt(index);
    const ranges = moves[index] ?? [];
    if (isMove(ranges, index)) {
      // To take a list apart joins its items one by one: each line is written once, not with each.
      const maps = tr.mapping.maps.slice(index, lastOf(index, isMove) + 1);
      const docs = maps.map((_map, step) => docAt(index + step + 1));
      placeLines(text, [before, ...docs], maps, nameMark);
      index += maps.length - 1;
      continue;
    }
    if (ranges.length > 0) {
      const after = docAt(index + 1);
      // From the back, so that the offsets in front stay those of `before`.
      for (const range of ranges.toReversed()) replace(text, before, after, range, nameMark);
      placeLines(text, [before, after], tr.mapping.maps.slice(index, index + 1), nameMark);
      continue;
    }
    // Marks and attributes: nothing moves. All such steps in a row at once, as a name for each of
    // many groups would otherwise write every line in them again and again.
    index = lastOf(index, (next) => next.length === 0);
    const after = docAt(index + 1);
    const start = before.content.findDiffStart(after.content);
    const end = before.content.findDiffEnd(after.content);
    if (start === null || end === null) continue;
    const to = Math.max(start + 1, end.a);
    format(
      text,
      offsetAt(before, start),
      runsBetween(before, start, to),
      runsBetween(after, start, to),
      nameMark,
    );
  }
}
