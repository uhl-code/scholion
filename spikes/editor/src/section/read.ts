// From Loro to the editor (M00-11k): a change of the text becomes steps of a transaction at the very
// places it touched, so that ProseMirror carries the caret, a composition and decorations along.
import type { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { type Attributes, isRecord, isSameIn, lineNode, lineValue, positionAt } from './lines.ts';
import {
  ATOM,
  inlineNode,
  isMarkOf,
  isParagraph,
  PARAGRAPH,
  PARAGRAPH_CHARACTER,
  readAttributes,
  runsOf,
  type TextDelta,
} from './text.ts';

/** Whether two positions are in blocks that stand side by side in the same one. */
function areSiblings(doc: Node, from: number, to: number): boolean {
  const [$from, $to] = [doc.resolve(from), doc.resolve(to)];
  return $from.depth === $to.depth && $from.sharedDepth(to) >= $from.depth - 1;
}

/**
 * Each step, and each place looked up, costs time in proportion to the section; beyond so many of
 * either, drawing it anew is quicker.
 */
const MAX_STEPS = 500;

/**
 * Applies a change of the text to `tr`. Returns whether the first paragraph is bare afterwards, or
 * undefined where the caller has to read the whole section anew: after a long change, where a line
 * now stands in another list, quote or table than its neighbour, and where a character became, or
 * ceased to be, a paragraph or an atom, which no device of ours writes.
 */
export function applyDelta(
  tr: Transaction,
  delta: readonly TextDelta[],
  wasBare: boolean,
  /** What Loro has at a character after the change. */
  attributesAfter: (offset: number) => Attributes,
): boolean | undefined {
  const { schema } = tr.doc.type;
  const [start] = delta;
  // A change at the very start may take the first line feed away or put text in front of it. With an
  // imaginary paragraph before it that is a join or a split like any other.
  const isAtStart = start !== undefined && start.retain === undefined;
  if (isAtStart && !wasBare) tr.insert(0, lineNode(schema, {}));
  const bare = isAtStart || wasBare;
  const at = (offset: number): number => positionAt(tr.doc, offset, bare);
  let [offset, places] = [0, 0];
  for (const { insert, delete: deleted, retain, attributes } of delta) {
    if (tr.steps.length >= MAX_STEPS) return undefined;
    if (insert !== undefined) {
      for (const run of runsOf(insert, attributes)) {
        if (tr.steps.length >= MAX_STEPS) return undefined;
        if (isParagraph(run)) {
          const value = run.attributes[PARAGRAPH] as Attributes;
          const $at = tr.doc.resolve(at(offset));
          if (!isSameIn(value, lineValue(tr.doc, $at.before()))) return undefined;
          const { type, attrs: own } = lineNode(schema, value);
          tr.split($at.pos, 1, [{ type, attrs: own }]);
        } else tr.insert(at(offset), inlineNode(schema, run));
        offset += run.insert.length;
      }
    } else if (deleted !== undefined) {
      const [from, to] = [at(offset), at(offset + deleted)];
      if (!areSiblings(tr.doc, from, to)) return undefined;
      tr.delete(from, to);
    } else {
      // A mark for line feeds can be anywhere, and each character has to be looked up.
      const lineMarks = Object.keys(attributes ?? {}).filter((key) => isMarkOf(PARAGRAPH, key));
      places += lineMarks.length * retain;
      if (places > MAX_STEPS) return undefined;
      if (attributes && !format(tr, at, offset, retain, attributes, attributesAfter))
        return undefined;
      offset += retain;
    }
  }
  const first = tr.doc.firstChild;
  if (!bare || first === null) return false;
  if (first.content.size > 0 || tr.doc.childCount === 1) return true;
  tr.delete(0, first.nodeSize);
  return false;
}

function format(
  tr: Transaction,
  at: (offset: number) => number,
  offset: number,
  length: number,
  attributes: Attributes,
  attributesAfter: (offset: number) => Attributes,
): boolean {
  const { schema } = tr.doc.type;
  for (const [key, value] of Object.entries(attributes)) {
    const mark = schema.marks[key];
    if (mark) {
      if (value === true) tr.addMark(at(offset), at(offset + length), mark.create());
      else tr.removeMark(at(offset), at(offset + length), mark);
    } else if (isMarkOf(ATOM, key)) {
      return false;
    } else if (isMarkOf(PARAGRAPH, key)) {
      for (let index = offset; index < offset + length; index += 1) {
        const pos = at(index + 1) - 1;
        const node = tr.doc.nodeAt(pos);
        if (node?.isTextblock) {
          // The one that changed may be a neighbour's.
          const own = readAttributes(attributesAfter(index))[PARAGRAPH];
          if (!isRecord(own) || !isSameIn(own, lineValue(tr.doc, pos))) return false;
          const fresh = lineNode(schema, own);
          tr.setNodeMarkup(pos, fresh.type, fresh.attrs);
        } else if (tr.doc.textBetween(pos, pos + 1) === PARAGRAPH_CHARACTER) {
          return false;
        }
      }
    }
  }
  return true;
}

/** Makes the document of `tr` say what `doc` says; the view draws only the blocks that differ. */
export function replaceSection(tr: Transaction, doc: Node): void {
  if (!tr.doc.eq(doc)) tr.replaceWith(0, tr.doc.content.size, doc.content);
}
