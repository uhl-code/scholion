// What a change of the author's may write beside the words (M00-11m). Every line says again what it
// stands in, and with a few bytes a file can say a lot of thousands of lines. So a change that moves
// them, or makes more where such groups stand, would become an update of many megabytes.
import type { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import type { Mapping } from '@tiptap/pm/transform';
import { isSame, lineValue, sizeOf } from './lines.ts';
import { isOneByName } from './neighbours.ts';
import { linesBetween } from './write.ts';

/** Characters; ten thousand paragraphs in a quote say less. */
const MAX_WRITTEN = 2_000_000;
/** So many lines can always be written, or one that says more than that could not be split. */
const FEW = 2;

type Range = readonly [from: number, to: number];

/** From the first to the last place that each step changed, by their places after all of them. */
function reachesOf(tr: Transaction): Range[] {
  return tr.steps.flatMap((step, index) => {
    const places: number[] = [];
    step.getMap().forEach((_oldStart, _oldEnd, start, end) => places.push(start, end));
    if (places.length === 0) return [];
    const rest = tr.mapping.slice(index + 1);
    return [[rest.map(Math.min(...places), -1), rest.map(Math.max(...places), 1)] as const];
  });
}

/** The end of what a change began: the rest of a block that was split gets a new name, too. */
function endOf(doc: Node, [from, to]: Range): number {
  const $to = doc.resolve(to);
  let end = to;
  for (let { depth } = $to; depth > 0 && $to.before(depth) >= from; depth -= 1)
    end = $to.after(depth);
  return end;
}

/** The groups that need another name once a change ends here (ids.ts), as their neighbour has it. */
function renamedAt(doc: Node, end: number): Range[] {
  const renamed: Range[] = [];
  for (let $end = doc.resolve(end); ; $end = doc.resolve($end.after())) {
    const { nodeBefore: node, nodeAfter: next, pos } = $end;
    if (next !== null && isOneByName(node, next)) renamed.push([pos, pos + next.nodeSize]);
    if ($end.depth === 0) return renamed;
  }
}

/** Whether a change left a line alone, but not what it says, such as what it stands in. */
function isMoved(tr: Transaction, back: Mapping, pos: number): boolean {
  const old = back.map(pos);
  const wasLine = tr.before.nodeAt(old)?.isTextblock === true;
  return wasLine && !isSame(lineValue(tr.before, old), lineValue(tr.doc, pos));
}

function isLittle(doc: Node, lines: ReadonlySet<number>): boolean {
  if (lines.size <= FEW) return true;
  let written = 0;
  for (const pos of lines) {
    const weight = Number(doc.nodeAt(pos)?.attrs['weight']);
    written += Math.max(weight, sizeOf(lineValue(doc, pos)));
    if (written > MAX_WRITTEN) return false;
  }
  return true;
}

/** Whether a change writes little enough; what it deletes and the words in a line cost nothing. */
export function isAffordable(tr: Transaction): boolean {
  const lines = new Set<number>();
  for (const [from, to] of reachesOf(tr))
    for (const range of [[from, endOf(tr.doc, [from, to])] as const, ...renamedAt(tr.doc, to)])
      tr.doc.nodesBetween(...range, (node, pos) => {
        if (node.isTextblock) lines.add(pos);
        return !node.isTextblock;
      });
  const between = linesBetween(tr.before, tr.doc);
  // To tell which lines moved takes longer, and a section rarely says that much in all.
  if (isLittle(tr.doc, new Set([...lines, ...between]))) return true;
  const back = tr.mapping.invert();
  for (const pos of between) if (isMoved(tr, back, pos)) lines.add(pos);
  return isLittle(tr.doc, lines);
}
