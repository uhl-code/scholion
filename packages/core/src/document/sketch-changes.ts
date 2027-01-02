// What commands do to a sketch. Nothing here commits, as in outline-changes.ts. Blocks are named by
// their node, too, so that a key pressed in a long work does not search all of it.
import { type LoroDoc, LoroText, type LoroTreeNode } from 'loro-crdt';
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
import { ensureText, textIn, writeFields } from './fields.ts';
import { type BlockRef, isLocked, saysAnything } from './sketch.ts';
import { blockIds, isBlock } from './sketch-nodes.ts';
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
  { parent, index }: BlockPlace,
  { randomBytes }: Pick<Environment, 'randomBytes'>,
  isTaken: (id: string) => boolean,
): Result<BlockRef, SketchFailure> {
  const into = findParent(doc, parent);
  if (!into.ok) return into;
  const position = positionIn(into.value.children() ?? [], index);
  const id = createId('blk', { randomBytes }, isTaken);
  const node = sketchTree(doc).createNode(parent, position);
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

/** Moves a block with all in it: within its sketch or into another one. */
export function placeBlock(
  doc: LoroDoc,
  { node }: BlockRef,
  { parent, index }: BlockPlace,
): Changed {
  const block = findBlock(doc, node);
  if (!block.ok) return block;
  const into = findParent(doc, parent);
  if (!into.ok) return into;
  for (let up: LoroTreeNode | undefined = into.value; up !== undefined; up = up.parent()) {
    if (up.id === node) return failure({ code: 'inside-itself' });
  }
  // What a faulty program nested too deep can still be moved, as long as it goes no deeper.
  const depth = depthOf(into.value) + 1;
  if (depth > depthOf(block.value) && depth + heightOf(block.value) > MAX_DEPTH) {
    return failure({ code: 'too-deep' });
  }
  const siblings = into.value.children() ?? [];
  const others = siblings.filter(({ id }) => id !== node);
  const position = positionIn(others, index);
  const isThere = siblings.length > others.length;
  // Hidden blocks between the old and the new place make no difference to the author.
  if (isThere) {
    const at = siblings.findIndex(({ id }) => id === node);
    const between = others.slice(Math.min(at, position), Math.max(at, position));
    if (!between.some(showsAnything)) return success(false);
  }
  sketchTree(doc).move(node, parent, position);
  return success(true);
}

/**
 * Takes a block away with all in it. The nodes stay, emptied and marked: what another device types
 * into them or puts into them at the same time comes to light where they were.
 */
export function removeBlock(doc: LoroDoc, { id, node }: BlockRef): Changed {
  const block = findBlock(doc, node);
  if (!block.ok) return block;
  // What is nested too deep is shown beside the block, so it stays.
  const all = depthOf(block.value) < MAX_DEPTH ? withAll(block.value) : [block.value];
  if (all.some(({ data }) => isLocked(data))) return failure({ code: 'locked', id });
  const before = doc.opCount();
  for (const { data } of all) {
    const text = data.get('text');
    if (text instanceof LoroText && text.length > 0) text.delete(0, text.length);
    else if (typeof text === 'string') data.delete('text');
    if (data.get('gone') !== true) data.set('gone', true);
  }
  return success(doc.opCount() > before);
}

/** Changes what a block says beside its text. */
export function writeBlock(
  doc: LoroDoc,
  { node }: BlockRef,
  changes: Partial<BlockValues>,
): Changed {
  const block = findBlock(doc, node);
  if (!block.ok) return block;
  const before = doc.opCount();
  writeFields<BlockValues>(block.value.data, blockFields, BLOCK_DEFAULTS, changes);
  return success(doc.opCount() > before);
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
  return success(doc.opCount() > before);
}

/** A node that is there; other programs may delete one. */
function findNode(doc: LoroDoc, node: TreeNodeId): Result<LoroTreeNode, SketchFailure> {
  const tree = sketchTree(doc);
  const found = tree.has(node) && !tree.isNodeDeleted(node) ? tree.getNodeByID(node) : undefined;
  return found === undefined ? failure({ code: 'no-such-block', node }) : success(found);
}

function findBlock(doc: LoroDoc, node: TreeNodeId): Result<LoroTreeNode, SketchFailure> {
  const found = findNode(doc, node);
  return found.ok && !isBlock(found.value) ? failure({ code: 'no-such-block', node }) : found;
}

/** A node that blocks can go into. */
function findParent(doc: LoroDoc, node: TreeNodeId): Result<LoroTreeNode, SketchFailure> {
  const found = findNode(doc, node);
  if (!found.ok) return found;
  return depthOf(found.value) < MAX_DEPTH ? found : failure({ code: 'too-deep' });
}

/** At which level a block stands, from 1; 0 for the node of a sketch. */
function depthOf(node: LoroTreeNode): number {
  let depth = 0;
  for (let up: LoroTreeNode | undefined = node; up !== undefined; up = up.parent()) {
    if (isBlock(up)) depth += 1;
  }
  return depth;
}

/** How many levels are below a block, hidden ones included. */
function heightOf(node: LoroTreeNode): number {
  let height = -1;
  for (let level = [node]; level.length > 0; height++) {
    level = level.flatMap((at) => at.children() ?? []);
  }
  return height;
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
const showsAnything = (node: LoroTreeNode): boolean =>
  saysAnything(node.data) || withAll(node).some(({ data }) => saysAnything(data));
