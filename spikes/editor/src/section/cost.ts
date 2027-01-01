// What a change of the author's may write beside the words (M00-11m). Every line says again what it
// stands in, and with a few bytes a file can say a lot of thousands of lines. So a change that moves
// them, or makes more where such groups stand, would become an update of many megabytes.
import type { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { changesOf } from './changes.ts';
import { isSame, lineValue, sizeOf } from './lines.ts';
import { isOneByName } from './neighbours.ts';

/** Characters; ten thousand paragraphs in a quote say less. */
const MAX_WRITTEN = 2_000_000;
/** So many lines can always be written, or one that says more than that could not be split. */
const FEW = 2;

type Range = readonly [from: number, to: number];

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

/** How much a line said when it was read, unless that was little. */
const weightAt = (doc: Node, pos: number): number => Number(doc.nodeAt(pos)?.attrs['weight']);

/** Whether a change writes little enough; what it deletes and the words in a line cost nothing. */
export function isAffordable(tr: Transaction): boolean {
  const { lines, reaches } = changesOf(tr);
  const weights = new Map(
    lines.flatMap(({ pos, old }) => (old === undefined ? [] : [[pos, weightAt(tr.before, old)]])),
  );
  const sizes = new Map<number, number>();
  const count = (pos: number, value = lineValue(tr.doc, pos)): void => {
    sizes.set(pos, Math.max(weights.get(pos) ?? 0, weightAt(tr.doc, pos), sizeOf(value)));
  };
  for (const { pos, old } of lines) {
    const value = lineValue(tr.doc, pos);
    if (old === undefined || !isSame(lineValue(tr.before, old), value)) count(pos, value);
  }
  // What it touched and has no name gets one (ids.ts).
  for (const [from, to] of reaches)
    for (const range of [[from, endOf(tr.doc, [from, to])] as const, ...renamedAt(tr.doc, to)])
      tr.doc.nodesBetween(...range, (node, pos) => {
        if (node.isTextblock && !sizes.has(pos)) count(pos);
        return !node.isTextblock;
      });
  const written = Array.from(sizes.values()).reduce((sum, size) => sum + size, 0);
  return sizes.size <= FEW || written <= MAX_WRITTEN;
}
