// What a change of the author's may write beside the words (M00-11m). Every line says again what it
// stands in, and with a few bytes a file can say a lot of thousands of lines. So a change that moves
// them, or makes more where such groups stand, would become an update of many megabytes.
import type { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { AttrStep } from '@tiptap/pm/transform';
import { lineValue, sizeOf } from './lines.ts';
import { isOneByName } from './neighbours.ts';

/** Characters; ten thousand paragraphs in a quote say less. */
const MAX_WRITTEN = 2_000_000;
/** What a line counts at most, so that a few can always be written, whatever a file says of them. */
const MAX_OF_LINE = 100_000;

type Range = readonly [from: number, to: number];

/**
 * From the first to the last place that each step changed, by their places after all of them. Each
 * step is written by itself, so that lines in two of them count twice.
 */
function reachesOf(tr: Transaction): Range[] {
  return tr.steps.flatMap((step, index) => {
    const places: number[] = [];
    step.getMap().forEach((_oldStart, _oldEnd, start, end) => places.push(start, end));
    if (step instanceof AttrStep)
      places.push(step.pos, step.pos + (tr.docs[index]?.nodeAt(step.pos)?.nodeSize ?? 0));
    if (places.length === 0) return [];
    const rest = tr.mapping.slice(index + 1);
    return [[rest.map(Math.min(...places), -1), rest.map(Math.max(...places), 1)] as const];
  });
}

/** The group behind a place that needs another name now (ids.ts). */
function renamedAt(doc: Node, place: number): Range | undefined {
  const { nodeBefore: node, nodeAfter: next } = doc.resolve(place);
  return next !== null && isOneByName(node, next) ? [place, place + next.nodeSize] : undefined;
}

/** Whether a change writes little enough; what it deletes and the words in a line cost nothing. */
export function isAffordable(tr: Transaction): boolean {
  let left = MAX_WRITTEN;
  const count = ([from, to]: Range): void => {
    tr.doc.nodesBetween(from, to, (node, pos) => {
      if (left < 0) return false;
      if (!node.isTextblock) return true;
      const size = Math.max(Number(node.attrs['weight']), sizeOf(lineValue(tr.doc, pos)));
      left -= Math.min(size, MAX_OF_LINE);
      return false;
    });
  };
  for (const [from, to] of reachesOf(tr)) {
    count([from, to]);
    const renamed = renamedAt(tr.doc, to);
    if (renamed) count(renamed);
  }
  return left >= 0;
}
