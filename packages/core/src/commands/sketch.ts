// Commands for the blocks of sketches: what Enter, Tab, Backspace, dragging and the menus do.
import type { LoroText } from 'loro-crdt';
import { z } from 'zod';
import { outlineNodes } from '../document/outline-nodes.ts';
import {
  bearBlock,
  type BlockPlace,
  blockText,
  blockWords,
  copyKind,
  depthOf,
  findBlock,
  findNode,
  removable,
  removeBlock,
  repairBlock,
  showBlock,
  type SketchFailure,
  writeBlock,
} from '../document/sketch-changes.ts';
import {
  checkIndent,
  checkMove,
  indentAll,
  isInside,
  moveAll,
  outdentAll,
  type Selection,
  selectBlocks,
  unwrap,
} from '../document/sketch-moves.ts';
import { ensureSketchRoots, sectionAround, sketchRoot } from '../document/sketch-nodes.ts';
import { carryWords, movableWords } from '../document/sketch-words.ts';
import type { BlockRef } from '../document/sketch.ts';
import { isId } from '../id.ts';
import { failure, type Result, success } from '../result.ts';
import { blockFields, type BlockId, MAX_DEPTH } from '../schema/block.ts';
import type { SectionId } from '../schema/section.ts';
import { type TreeNodeId, treeNodeId } from '../schema/values.ts';
import { command, type Work } from './command.ts';
import { index, sectionId } from './outline.ts';
import { checkEdit, editText, type Outdated, textEdit, typedIn, words } from './text.ts';

// Zod would otherwise try `new Function`, which the CSP of the app refuses (ADR-0012).
z.config({ jitless: true });

/** Whoever calls may hand over the block as it was read, with everything in it. */
const block = z.object({ id: z.custom<BlockId>((value) => isId(value, 'blk')), node: treeNodeId });
const blocks = z.array(block).min(1);

const place = z.strictObject({
  /** The node of a sketch or of a block, or the section into whose sketch it goes. */
  parent: z.union([treeNodeId, z.strictObject({ section: sectionId.nullable() })]),
  index,
});
type Place = z.infer<typeof place>;

type PlaceFailure =
  | SketchFailure
  | { readonly code: 'no-such-section'; readonly id: SectionId }
  /** Another device has deleted the section meanwhile: whatever goes there would be out of sight. */
  | { readonly code: 'not-in-outline'; readonly id: SectionId };
type Doc = Work['doc'];

/** Makes a block, and says how to find it. */
export const insertBlock = command({
  name: 'sketch.insertBlock',
  args: z.strictObject({ place, type: blockFields.type.optional(), text: words.optional() }),
  callers: ['ui'],
  prepare: (work, { place }): Result<BlockRef, PlaceFailure> => {
    const at = locate(work.doc, place);
    return at.ok ? bear(work, at.value) : at;
  },
  run: ({ doc }, { type, text = '' }, made): Result<BlockRef, PlaceFailure> => {
    const written = blockText(doc, made);
    if (!written.ok) return written;
    showBlock(doc, made);
    if (type !== undefined) writeBlock(doc, made, { type });
    if (text !== '') written.value.insert(0, text);
    return success(made);
  },
});

/** Writes in a block. */
export const editBlockText = command({
  name: 'sketch.editText',
  args: z.strictObject({ block, edit: textEdit }),
  callers: ['ui'],
  prepare: ({ doc }, { block, edit }): Result<LoroText, SketchFailure | Outdated> => {
    const now = blockWords(doc, block);
    if (!now.ok) return now;
    const checked = checkEdit(now.value, edit);
    if (!checked.ok) return checked;
    repairBlock(doc, block);
    return blockText(doc, block);
  },
  run: ({ doc }, { block, edit }, text) => {
    showBlock(doc, block);
    return editText(text, edit);
  },
  typed: ({ edit }, text) => typedIn(text, edit),
});

/** Moves blocks with all in them, within their sketch or into another one, one behind the other. */
export const moveBlocks = command({
  name: 'sketch.moveBlocks',
  args: z.strictObject({ blocks, place }),
  callers: ['ui'],
  prepare: (
    { doc },
    { blocks, place },
  ): Result<{ selection: Selection; at: BlockPlace }, PlaceFailure> => {
    const selected = selectBlocks(doc, blocks);
    if (!selected.ok) return selected;
    const selection = selected.value;
    const at = locate(doc, place);
    if (!at.ok) return at;
    const checked = checkMove(doc, selection, at.value.parent);
    if (!checked.ok) return checked;
    repairAll(doc, blocks);
    return success({ selection, at: at.value });
  },
  run: ({ doc }, _args, { selection, at }) =>
    changing(doc, () => {
      moveAll(doc, selection, at);
    }),
});

/** Each goes into the block above it, at the end. */
export const indentBlocks = command({
  name: 'sketch.indentBlocks',
  args: z.strictObject({ blocks }),
  callers: ['ui'],
  prepare: ({ doc }, { blocks }): Result<Selection, SketchFailure> => {
    const selected = selectBlocks(doc, blocks);
    if (!selected.ok) return selected;
    const checked = checkIndent(doc, selected.value);
    if (!checked.ok) return checked;
    repairAll(doc, blocks);
    return selected;
  },
  run: ({ doc }, _args, selection) =>
    changing(doc, () => {
      indentAll(doc, selection);
    }),
});

/** Each goes out of the block it is in and behind it; what followed it there goes into it. */
export const outdentBlocks = command({
  name: 'sketch.outdentBlocks',
  args: z.strictObject({ blocks }),
  callers: ['ui'],
  prepare: ({ doc }, { blocks }): Result<Selection, SketchFailure> => {
    const selected = selectBlocks(doc, blocks);
    if (selected.ok) repairAll(doc, blocks);
    return selected;
  },
  run: ({ doc }, _args, selection) =>
    changing(doc, () => {
      outdentAll(doc, selection);
    }),
});

/**
 * Enter in a block: the words before the caret become a block of their own above it, and the rest
 * keeps the block with its ID and all in it. Says how to find the new one.
 */
export const splitBlock = command({
  name: 'sketch.splitBlock',
  args: z.strictObject({
    block,
    /** All the words in front of the caret, so that the block is never split anywhere else. */
    before: words,
  }),
  callers: ['ui'],
  prepare: (work, { block, before }): Result<BlockRef, PlaceFailure | Outdated> => {
    const { doc } = work;
    const now = movableWords(doc, block);
    if (!now.ok) return now;
    if (!now.value.startsWith(before)) return failure({ code: 'outdated' });
    const checked = checkTarget(doc, block.node);
    if (!checked.ok) return checked;
    const found = findBlock(doc, block.node);
    if (found.ok && depthOf(found.value) > MAX_DEPTH) return failure({ code: 'too-deep' });
    repairBlock(doc, block);
    return bear(work, { before: block });
  },
  run: ({ doc }, { block, before }, above): Result<BlockRef, PlaceFailure | Outdated> => {
    const [from, to] = [blockText(doc, block), blockText(doc, above)];
    if (!from.ok) return from;
    if (!to.ok) return to;
    showBlock(doc, above);
    showBlock(doc, block);
    copyKind(doc, block, above);
    carryWords(from.value, before.length, to.value);
    return success(above);
  },
});

/**
 * Backspace at the start of a block: its words, whatever they are by now, go to the end of another
 * one, and the blocks in it take its place. Says where in the other one they begin.
 */
export const joinBlocks = command({
  name: 'sketch.joinBlocks',
  args: z.strictObject({ block, into: block }),
  callers: ['ui'],
  prepare: ({ doc }, { block, into }): Result<null, PlaceFailure> => {
    for (const checked of [movableWords(doc, block), blockWords(doc, into)]) {
      if (!checked.ok) return checked;
    }
    if (isInside(doc, into, block)) return failure({ code: 'inside-itself' });
    const checked = checkTarget(doc, into.node);
    if (checked.ok) repairAll(doc, [block, into]);
    return checked;
  },
  run: ({ doc }, { block, into }): Result<number, PlaceFailure> => {
    const [from, to] = [blockText(doc, block), blockText(doc, into)];
    if (!from.ok) return from;
    if (!to.ok) return to;
    const at = to.value.length;
    showBlock(doc, into);
    carryWords(from.value, from.value.length, to.value);
    unwrap(doc, block);
    const gone = removeBlock(doc, block);
    return gone.ok ? success(at) : gone;
  },
});

/** Takes blocks away with all in them. */
export const removeBlocks = command({
  name: 'sketch.removeBlocks',
  args: z.strictObject({ blocks }),
  callers: ['ui'],
  prepare: ({ doc }, { blocks }): Result<null, SketchFailure> => {
    for (const block of blocks) {
      const all = removable(doc, block);
      if (!all.ok) return all;
    }
    repairAll(doc, blocks);
    return success(null);
  },
  run: ({ doc }, { blocks }) => changeEach(blocks, (block) => removeBlock(doc, block)),
});

/** Type, tick and whether the blocks in them are hidden. */
export const setBlocks = command({
  name: 'sketch.setBlocks',
  args: z.strictObject({ blocks, changes: z.strictObject(blockFields).partial() }),
  callers: ['ui'],
  prepare: ({ doc }, { blocks }): Result<null, SketchFailure> => {
    for (const { node } of blocks) {
      const found = findBlock(doc, node);
      if (!found.ok) return found;
    }
    repairAll(doc, blocks);
    return success(null);
  },
  run: ({ doc }, { blocks, changes }) =>
    changeEach(blocks, (block) => writeBlock(doc, block, changes)),
});

/** The place in the document; the node of a sketch is made where it is missing. */
function locate(doc: Doc, { parent, index }: Place): Result<BlockPlace, PlaceFailure> {
  const at = { index: index ?? Infinity };
  if (typeof parent === 'string') {
    const checked = checkTarget(doc, parent);
    return checked.ok ? success({ ...at, parent }) : checked;
  }
  const { section } = parent;
  if (section !== null) {
    const found = outlineNodes(doc).byId.get(section);
    if (found === undefined) return failure({ code: 'no-such-section', id: section });
    if (found.area !== 'outline') return failure({ code: 'not-in-outline', id: section });
  }
  if (sketchRoot(doc, section) === undefined) ensureSketchRoots(doc);
  const node = sketchRoot(doc, section);
  if (node === undefined) throw new Error('ensureSketchRoots has made no node');
  return success({ ...at, parent: node.id });
}

/** Whether what comes to a node can be seen there: not in a section that is deleted or withdrawn. */
function checkTarget(doc: Doc, id: TreeNodeId): Result<null, PlaceFailure> {
  const node = findNode(doc, id);
  if (!node.ok) return node;
  const section = sectionAround(doc, node.value);
  return section === undefined || section.area === 'outline'
    ? success(null)
    : failure({ code: 'not-in-outline', id: section.id });
}

const bear = (
  { doc, environment, takeBlockId }: Work,
  place: BlockPlace | { readonly before: BlockRef },
) => bearBlock(doc, place, environment, (id) => !takeBlockId(id));

/** Once nothing speaks against the change any more. */
function repairAll(doc: Doc, blocks: readonly BlockRef[]): void {
  for (const block of blocks) repairBlock(doc, block);
}

/** Whether anything was written. */
function changing(doc: Doc, change: () => void): Result<boolean, never> {
  const before = doc.opCount();
  change();
  return success(doc.opCount() > before);
}

/** Whether any of them changed. */
function changeEach(
  blocks: readonly BlockRef[],
  change: (block: BlockRef) => Result<boolean, SketchFailure>,
): Result<boolean, SketchFailure> {
  let isChanged = false;
  for (const block of blocks) {
    const done = change(block);
    if (!done.ok) return done;
    isChanged ||= done.value;
  }
  return success(isChanged);
}
