// From Loro to the editor (M00-11k): a change of the text becomes steps of a transaction at the very
// places it touched, so that ProseMirror carries the caret, a composition and decorations along.
import type { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import {
  ATOM,
  type Attributes,
  inlineNode,
  isMarkOf,
  isParagraph,
  isRecord,
  PARAGRAPH,
  PARAGRAPH_CHARACTER,
  paragraphAttrs,
  positionAt,
  readAttributes,
  runsOf,
  type TextDelta,
} from './text.ts';

const bareParagraph = (doc: Node): Node =>
  doc.type.schema.node('paragraph', paragraphAttrs(undefined));

/** Each step costs time in proportion to the section; beyond so many, drawing it anew is quicker. */
const MAX_STEPS = 500;

/**
 * Applies a change of the text to `tr`. Returns whether the first paragraph is bare afterwards, or
 * undefined where the caller has to read the whole section anew: after a long change, and where a
 * character became, or ceased to be, a paragraph or an atom, which no device of ours writes.
 */
export function applyDelta(
  tr: Transaction,
  delta: readonly TextDelta[],
  wasBare: boolean,
  /** What Loro has at a character after the change. */
  attributesAfter: (offset: number) => Attributes,
): boolean | undefined {
  const { schema } = tr.doc.type;
  const paragraph = schema.node('paragraph').type;
  const [start] = delta;
  // A change at the very start may take the first line feed away or put text in front of it. With an
  // imaginary paragraph before it that is a join or a split like any other.
  const isAtStart = start !== undefined && start.retain === undefined;
  if (isAtStart && !wasBare) tr.insert(0, bareParagraph(tr.doc));
  const bare = isAtStart || wasBare;
  const at = (offset: number): number => positionAt(tr.doc, offset, bare);
  let offset = 0;
  for (const { insert, delete: deleted, retain, attributes } of delta) {
    if (insert !== undefined) {
      for (const run of runsOf(insert, attributes)) {
        if (tr.steps.length >= MAX_STEPS) return undefined;
        if (isParagraph(run))
          tr.split(at(offset), 1, [
            { type: paragraph, attrs: paragraphAttrs(run.attributes[PARAGRAPH]) },
          ]);
        else tr.insert(at(offset), inlineNode(schema, run));
        offset += run.insert.length;
      }
    } else if (deleted !== undefined) {
      tr.delete(at(offset), at(offset + deleted));
    } else {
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
  const paragraph = schema.nodes['paragraph'];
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
        if (node?.type === paragraph) {
          // The one that changed may be a neighbour's.
          const own = readAttributes(attributesAfter(index))[PARAGRAPH];
          if (!isRecord(own)) return false;
          tr.setNodeMarkup(pos, undefined, paragraphAttrs(own));
        } else if (tr.doc.textBetween(pos, pos + 1) === PARAGRAPH_CHARACTER) {
          return false;
        }
      }
    }
  }
  return true;
}

/** Makes the document of `tr` say what `doc` says. */
export function replaceSection(tr: Transaction, doc: Node): void {
  if (!tr.doc.eq(doc)) tr.replaceWith(0, tr.doc.content.size, doc.content);
}
