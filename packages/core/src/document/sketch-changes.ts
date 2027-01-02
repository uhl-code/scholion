// What commands do to a sketch. Nothing here commits, as in outline-changes.ts. Blocks are named by
// their node, too, so that a key pressed in a long work does not search all of it.
import { type LoroDoc, LoroText, type LoroTreeNode, type TreeID } from 'loro-crdt';
import type { Environment } from '../environment.ts';
import { createId } from '../id.ts';
import { failure, type Result, success } from '../result.ts';
import {
  BLOCK_DEFAULTS,
  blockFields,
  type BlockId,
  type BlockValues,
  MAX_DEPTH,
} from '../schema/block.ts';
import type { TreeNodeId } from '../schema/values.ts';
import { type Changes, ensureText, readFields, readTexts, textIn, writeFields } from './fields.ts';
import { type BlockRef, isLocked, saysAnything } from './sketch.ts';
import { adoptLoose, blockIds, isBlock, topOf } from './sketch-nodes.ts';
import { sketchTree } from './trees.ts';

/** Where a block goes: into the node of a sketch, which is its top, or of another block. */
export interface BlockPlace {
  readonly parent: TreeNodeId;
  /**
   * Counted without the block itself and without hidden ones; whatever is too large is the end. Only
   * what stands in `parent` counts, not what is shown there because it is nested too deep or because
   * a damaged document has two nodes for a section.
   */
  readonly index: number;
}

/** Another device can have changed the sketch since the author saw it. */
export type SketchFailure =
  | { readonly code: 'no-such-block'; readonly node: TreeNodeId }
  | { readonly code: 'inside-itself' }
  /** Nothing is shown deeper than `MAX_DEPTH`. */
  | { readonly code: 'too-deep' }
  /** It says something that this version cannot show. */
  | { readonly code: 'locked'; readonly id: BlockId };

type Changed = Result<boolean, SketchFailure>;

/**
 * First half of making a block: it comes into being where it will stand, but hidden. The caller
 * commits with an origin that undo leaves out, and then shows the block. Undoing that hides it again
 * and deletes nothing that another device has put into it (M00-11l).
 */
export function bearBlock(
  doc: LoroDoc,
  place: BlockPlace | { readonly before: BlockRef },
  { randomBytes }: Pick<Environment, 'randomBytes'>,
  isTaken: (id: string) => boolean,
): Result<BlockRef, SketchFailure> {
  let at: { readonly parent: TreeID; readonly index: number };
  if ('before' in place) {
    const block = findBlock(doc, place.before.node);
    if (!block.ok) return block;
    const parent = block.value.parent();
    if (parent === undefined) throw new Error('A block in no sketch: repairBlock');
    const siblings = parent.children() ?? [];
    at = { parent: parent.id, index: siblings.findIndex(({ id }) => id === block.value.id) };
  } else {
    const into = findParent(doc, place.parent);
    if (!into.ok) return into;
    at = { parent: into.value.id, index: positionIn(into.value.children() ?? [], place.index) };
  }
  const id = createId('blk', { randomBytes }, isTaken);
  const node = sketchTree(doc).createNode(at.parent, at.index);
  node.data.set('id', id);
  node.data.set('gone', true);
  ensureText(node.data, 'text');
  return success({ id, node: node.id });
}

/** Shows a block that was born: the author's own change. */
export function showBlock(doc: LoroDoc, { node }: BlockRef): Changed {
  const block = findBlock(doc, node);
  if (!block.ok) return block;
  const isHidden = block.value.data.get('gone') !== undefined;
  if (isHidden) block.value.data.delete('gone');
  return success(isHidden);
}

/**
 * Takes a block away with all in it. The nodes stay, emptied and marked: what another device types
 * into them or puts into them at the same time comes to light where they were.
 */
export function removeBlock(doc: LoroDoc, { id, node }: BlockRef): Changed {
  const all = removable(doc, { id, node });
  if (!all.ok) return all;
  const before = doc.opCount();
  for (const { data } of all.value) {
    const text = data.get('text');
    if (text instanceof LoroText && text.length > 0) text.delete(0, text.length);
    else if (typeof text === 'string') data.delete('text');
    if (data.get('gone') !== true) data.set('gone', true);
  }
  return success(doc.opCount() > before);
}

/** What goes with a block that is taken away, unless the author would not see what is lost. */
export function removable(
  doc: LoroDoc,
  { id, node }: BlockRef,
): Result<readonly LoroTreeNode[], SketchFailure> {
  const block = findBlock(doc, node);
  if (!block.ok) return block;
  // What is nested too deep is shown beside the block, so it stays.
  const all = depthOf(block.value) < MAX_DEPTH ? withAll(block.value) : [block.value];
  return all.some(({ data }) => isLocked(data)) ? failure({ code: 'locked', id }) : success(all);
}

/** Changes what a block says beside its text. */
export function writeBlock(
  doc: LoroDoc,
  { node }: BlockRef,
  changes: Changes<BlockValues>,
): Changed {
  const block = findBlock(doc, node);
  if (!block.ok) return block;
  const before = doc.opCount();
  writeFields<BlockValues>(block.value.data, blockFields, BLOCK_DEFAULTS, changes);
  return success(doc.opCount() > before);
}

/** Gives a block the type and the tick of another one, as far as this version knows its type. */
export function copyKind(doc: LoroDoc, from: BlockRef, to: BlockRef): void {
  const block = findBlock(doc, from.node);
  if (!block.ok) return;
  const { value } = readFields<BlockValues>(block.value.data, blockFields, BLOCK_DEFAULTS);
  writeBlock(doc, to, { type: value.type, checked: value.checked });
}

/** What a block says, without its formatting, before anything is repaired or written. */
export function blockWords(doc: LoroDoc, { id, node }: BlockRef): Result<string, SketchFailure> {
  const block = findBlock(doc, node);
  if (!block.ok) return block;
  const { data } = block.value;
  return isLocked(data)
    ? failure({ code: 'locked', id })
    : success(readTexts(data, ['text']).texts.text);
}

/** The text of a block, for writing into it; `repairBlock` makes one that is missing. */
export function blockText(doc: LoroDoc, { id, node }: BlockRef): Result<LoroText, SketchFailure> {
  const block = findBlock(doc, node);
  if (!block.ok) return block;
  if (isLocked(block.value.data)) return failure({ code: 'locked', id });
  return success(textIn(block.value.data, 'text'));
}

/**
 * Brings a block into the form that commands rely on, as `repairSection` does for a section. A
 * reference can be older than the ID the block has by now, so its word does not count.
 */
export function repairBlock(doc: LoroDoc, { id, node }: BlockRef): Changed {
  const block = findBlock(doc, node);
  if (!block.ok) return block;
  const { data } = block.value;
  const before = doc.opCount();
  if (data.get('id') !== id) {
    const known = blockIds(doc).get(node);
    if (known !== undefined && data.get('id') !== known) data.set('id', known);
  }
  if (!isLocked(data)) ensureText(data, 'text');
  if (isBlock(topOf(block.value))) adoptLoose(doc);
  return success(doc.opCount() > before);
}

/** A node that is there; other programs may delete one. */
export function findNode(doc: LoroDoc, node: TreeNodeId): Result<LoroTreeNode, SketchFailure> {
  const tree = sketchTree(doc);
  const found = tree.has(node) && !tree.isNodeDeleted(node) ? tree.getNodeByID(node) : undefined;
  return found === undefined ? failure({ code: 'no-such-block', node }) : success(found);
}

/** A block that is there. */
export function findBlock(doc: LoroDoc, node: TreeNodeId): Result<LoroTreeNode, SketchFailure> {
  const found = findNode(doc, node);
  return found.ok && !isBlock(found.value) ? failure({ code: 'no-such-block', node }) : found;
}

/** A node that blocks can go into. */
export function findParent(doc: LoroDoc, node: TreeNodeId): Result<LoroTreeNode, SketchFailure> {
  const found = findNode(doc, node);
  if (!found.ok) return found;
  return depthOf(found.value) < MAX_DEPTH ? found : failure({ code: 'too-deep' });
}

/** At which level a block stands, from 1; 0 for the node of a sketch. */
export function depthOf(node: LoroTreeNode): number {
  let depth = 0;
  for (let up: LoroTreeNode | undefined = node; up !== undefined; up = up.parent()) {
    if (isBlock(up)) depth += 1;
  }
  return depth;
}

/** Where the `index`-th of the blocks that are shown stands among all. */
function positionIn(all: readonly LoroTreeNode[], index: number): number {
  const shown = all.filter(showsAnything);
  const before = shown[Math.max(Math.trunc(index), 0)];
  return before === undefined ? all.length : all.indexOf(before);
}

/** A node and everything in it, without recursion. */
export function withAll(node: LoroTreeNode): readonly LoroTreeNode[] {
  const found: LoroTreeNode[] = [];
  const next = [node];
  for (let at = next.pop(); at !== undefined; at = next.pop()) {
    found.push(at);
    for (const child of at.children() ?? []) next.push(child);
  }
  return found;
}

/** Whether a block is shown, for its own sake or for a block in it. */
export const showsAnything = (node: LoroTreeNode): boolean =>
  saysAnything(node.data) || withAll(node).some(({ data }) => saysAnything(data));
