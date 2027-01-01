// Which lines a change of the author's touches, and where each of them stood before (M00-11m). Every
// line says again what it stands in, so to put something around a thousand lines changes a thousand
// marks, though no character. What is written (write.ts) and what it costs (cost.ts) both start here.
import type { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import type { StepMap } from '@tiptap/pm/transform';
import { lengthOf, LISTS, offsetAt, TABLE } from './lines.ts';
import { ATOM_CHARACTER, PARAGRAPH_CHARACTER } from './text.ts';

/** What a step put in the place of something else. */
export interface Range {
  readonly oldStart: number;
  readonly oldEnd: number;
  readonly newStart: number;
  readonly newEnd: number;
}

export function rangesOf(map: StepMap): Range[] {
  const ranges: Range[] = [];
  map.forEach((oldStart, oldEnd, newStart, newEnd) => {
    ranges.push({ oldStart, oldEnd, newStart, newEnd });
  });
  return ranges;
}

export const docAt = (tr: Transaction, step: number): Node => tr.docs[step] ?? tr.doc;

/** The characters between two positions, without what they say. */
export function wordsBetween(doc: Node, from: number, to: number): string {
  let words = '';
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.isText) words += (node.text ?? '').slice(Math.max(0, from - pos), to - pos);
    else if (pos < from || pos >= to) return;
    else if (node.isTextblock) words += PARAGRAPH_CHARACTER;
    else if (node.isInline) words += ATOM_CHARACTER;
  });
  return words;
}

interface Lines {
  readonly positions: readonly number[];
  readonly offsets: readonly number[];
}
const known = new WeakMap<Node, Lines>();

/** Where each line of a document starts, and how many characters stand in front of it. */
function linesOf(doc: Node): Lines {
  const old = known.get(doc);
  if (old) return old;
  const positions: number[] = [];
  const offsets: number[] = [];
  let offset = 0;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    positions.push(pos);
    offsets.push(offset);
    offset += lengthOf(node);
    return false;
  });
  const lines = { positions, offsets };
  known.set(doc, lines);
  return lines;
}

/** The place of a number in a sorted list, or of the first one behind it. */
function placeOf(list: readonly number[], wanted: number): number {
  let [low, high] = [0, list.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((list[middle] ?? Infinity) < wanted) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Characters that a step took out of the text, and as many as it put there. */
interface Splice {
  readonly at: number;
  readonly deleted: number;
  readonly inserted: number;
}

/** Of each step, in the order in which they are written: from the back. */
function splicesOf(tr: Transaction): Splice[][] {
  return tr.mapping.maps.map((map, step) => {
    const [before, after] = [docAt(tr, step), docAt(tr, step + 1)];
    return rangesOf(map).flatMap(({ oldStart, oldEnd, newStart, newEnd }) => {
      const old = wordsBetween(before, oldStart, oldEnd);
      const fresh = wordsBetween(after, newStart, newEnd);
      if (old === fresh) return [];
      return [{ at: offsetAt(before, oldStart), deleted: old.length, inserted: fresh.length }];
    });
  });
}

/** The offset a character had before some steps, unless one of them put it there. */
function offsetBefore(splices: readonly Splice[], offset: number): number | undefined {
  let place = offset;
  for (const { at, deleted, inserted } of splices.toReversed()) {
    if (place < at) continue;
    if (place < at + inserted) return undefined;
    place += deleted - inserted;
  }
  return place;
}

type Reach = readonly [from: number, to: number];

/** From the first to the last place that each step changed, by their places after all of them. */
function reachesOf(tr: Transaction): Reach[] {
  return tr.mapping.maps.flatMap((map, step) => {
    const ranges = rangesOf(map);
    if (ranges.length === 0) return [];
    const rest = tr.mapping.slice(step + 1);
    const from = Math.min(...ranges.map(({ newStart }) => newStart));
    const to = Math.max(...ranges.map(({ newEnd }) => newEnd));
    return [[rest.map(from), rest.map(to)] as const];
  });
}

/** From the first place where two documents differ to the last. */
function differenceOf(before: Node, after: Node): Reach[] {
  const from = before.content.findDiffStart(after.content);
  const end = before.content.findDiffEnd(after.content);
  return from === null || end === null ? [] : [[from, Math.max(from, end.b)]];
}

/** A line of the changed document, and where it stood before; one the change made stood nowhere. */
export interface ChangedLine {
  readonly pos: number;
  readonly offset: number;
  readonly old?: number;
}

export interface Changes {
  /** What it may have touched, and the line behind that, which may now be first in a group. */
  readonly lines: readonly ChangedLine[];
  readonly reaches: readonly Reach[];
  /** Where a group started that starts here now, or -1 if the change made it. */
  readonly placeBefore: (place: number) => number;
}
const found = new WeakMap<Transaction, Changes & { readonly steps: number }>();

/** What a transaction changed; asked for it more than once, it is found once. */
export function changesOf(tr: Transaction): Changes {
  const steps = tr.steps.length;
  const last = found.get(tr);
  if (last?.steps === steps) return last;
  const reaches = reachesOf(tr);
  const back = tr.mapping.invert();
  const places = new Map<number, number>();
  const placeBefore = (place: number): number => {
    let old = places.get(place);
    if (old === undefined) {
      const { deletedAfter, pos } = back.mapResult(place);
      old = deletedAfter ? -1 : pos;
      places.set(place, old);
    }
    return old;
  };
  const changes = { steps, reaches, lines: linesIn(tr, reaches), placeBefore };
  found.set(tr, changes);
  return changes;
}

function linesIn(tr: Transaction, reaches: readonly Reach[]): ChangedLine[] {
  const { positions, offsets } = linesOf(tr.doc);
  const touched = new Set<number>();
  for (const [from, to] of [...reaches, ...differenceOf(tr.before, tr.doc)]) {
    const last = Math.min(placeOf(positions, to), positions.length - 1);
    for (let index = placeOf(positions, from); index <= last; index += 1) touched.add(index);
  }
  const splices = splicesOf(tr).flat();
  const old = linesOf(tr.before);
  return Array.from(touched, (index) => {
    const offset = offsets[index] ?? 0;
    const stood = offsetBefore(splices, offset);
    const pos = positions[index] ?? 0;
    if (stood === undefined) return { pos, offset };
    return { pos, offset, old: old.positions[placeOf(old.offsets, stood)] ?? 0 };
  });
}

/** Where the groups start that a line stands in, one for each entry it says of them (lines.ts). */
function groupsOf(doc: Node, pos: number): number[] {
  const $pos = doc.resolve(pos);
  const places: number[] = [];
  for (let depth = 1; depth <= $pos.depth; depth += 1) {
    const { name } = $pos.node(depth).type;
    // A list and its item are one entry, and so are a table, its row and its cell.
    if (LISTS.includes(name)) depth += 1;
    else if (name === TABLE) depth += 2;
    places.push($pos.before(depth));
  }
  return places;
}

/**
 * Which of the groups that a line stood in before each of those around it now was. None, where the
 * change made it: also of a group that was split, the second part is new.
 */
export function groupsBefore(tr: Transaction, pos: number, old: number): (number | undefined)[] {
  const { placeBefore } = changesOf(tr);
  const were = groupsOf(tr.before, old);
  return groupsOf(tr.doc, pos).map((place) => {
    const index = were.indexOf(placeBefore(place));
    return index < 0 ? undefined : index;
  });
}
