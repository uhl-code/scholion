// The sketch's structural edits. prosemirror-flat-list's indent, outdent, Enter and Delete assume
// a looser schema than the sketch's (`doc → item+`, `item → line item*`): on a block with children
// they throw or leave a block without a line, and its move leaves the parent downwards but not
// upwards (ADR-0004, gaps). These work on whole blocks, children included, and keep every change
// inside a zoomed block, because what lies outside is hidden. Each is a plain ProseMirror command.
import type { Fragment, Node as PmNode, ResolvedPos } from '@tiptap/pm/model';
import { type Command, type EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import { zoomedId } from './zoom.ts';

/** Depth of the zoomed block on the way to `$pos`; 0 without a zoom, so the whole sketch counts. */
function zoomDepth(state: EditorState, $pos: ResolvedPos): number {
  const id = zoomedId(state);
  if (id === null) return 0;
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth);
    if (node.type.name === 'item' && node.attrs['id'] === id) return depth;
  }
  return 0;
}

/** Sibling blocks: children `start` to `end` (exclusive) of the node at `depth`, `from`–`to` in the doc. */
interface Blocks {
  readonly depth: number;
  readonly parent: PmNode;
  readonly start: number;
  readonly end: number;
  readonly from: number;
  readonly to: number;
}

/**
 * The blocks a selection touches, as siblings: the caret's block, or from the block the selection
 * starts in to the one it ends in, each with its children. A selection from a block into its own
 * children takes the block.
 */
function selectedBlocks(state: EditorState): Blocks | null {
  const { $from, $to } = state.selection;
  for (let depth = $from.sharedDepth($to.pos); depth >= 0; depth--) {
    const parent = $from.node(depth);
    const name = parent.type.name;
    // Index 0 of a block is its line, which is not a block of its own.
    if (name !== 'doc' && !(name === 'item' && $from.index(depth) > 0)) continue;
    const start = $from.index(depth);
    const end = $to.depth === depth ? $to.index(depth) : $to.index(depth) + 1;
    if (start >= end) return null;
    return {
      depth,
      parent,
      start,
      end,
      from: $from.posAtIndex(start, depth),
      to: $from.posAtIndex(end, depth),
    };
  }
  return null;
}

/** The selection again, `shift` positions on: every edit here moves the selected blocks as one. */
function shifted(tr: Transaction, state: EditorState, shift: number): Transaction {
  const { anchor, head } = state.selection;
  return tr.setSelection(TextSelection.create(tr.doc, anchor + shift, head + shift));
}

/** Tab: the blocks go under the block above them, as its last children; a collapsed one opens. */
export const indent: Command = (state, dispatch) => {
  const blocks = selectedBlocks(state);
  if (blocks === null || blocks.depth < zoomDepth(state, state.selection.$from)) return false;
  const first = blocks.parent.type.name === 'item' ? 1 : 0;
  if (blocks.start <= first) return false;
  if (dispatch) {
    const target = blocks.parent.child(blocks.start - 1);
    const moved = state.doc.slice(blocks.from, blocks.to).content;
    // The target ends where the blocks start; its closing token is the one position before.
    const tr = state.tr.delete(blocks.from, blocks.to).insert(blocks.from - 1, moved);
    if (target.attrs['collapsed'] === true) {
      tr.setNodeAttribute(blocks.from - target.nodeSize, 'collapsed', false);
    }
    dispatch(shifted(tr, state, -1).scrollIntoView());
  }
  return true;
};

/**
 * Shift+Tab: the blocks come out of their parent and stand after it. They keep their place on
 * screen: the blocks that followed them in the parent become children of the last one.
 */
export const outdent: Command = (state, dispatch) => {
  const blocks = selectedBlocks(state);
  if (blocks === null || blocks.depth <= zoomDepth(state, state.selection.$from)) return false;
  if (dispatch) {
    const { parent, depth } = blocks;
    const $from = state.selection.$from;
    const parentPos = $from.before(depth);
    const contentStart = $from.start(depth);
    const kept = parent.copy(parent.content.cut(0, blocks.from - contentStart));
    const following = parent.content.cut(blocks.to - contentStart);
    const moved: PmNode[] = [];
    for (let index = blocks.start; index < blocks.end; index++) moved.push(parent.child(index));
    const last = moved.pop();
    if (last === undefined) return false;
    moved.push(following.size === 0 ? last : adopt(last, following));
    const tr = state.tr.replaceWith(parentPos, parentPos + parent.nodeSize, [kept, ...moved]);
    // `kept` ends one closing token later than the blocks started.
    dispatch(shifted(tr, state, 1).scrollIntoView());
  }
  return true;
};

/** A block with more children at its end, opened so that they stay in sight. */
const adopt = (block: PmNode, children: Fragment): PmNode =>
  block.type.create(
    { ...block.attrs, collapsed: false },
    block.content.append(children),
    block.marks,
  );

/** Alt+↑ / Alt+↓: the blocks change places with the sibling above or below; never leave the parent. */
const move =
  (direction: 'up' | 'down'): Command =>
  (state, dispatch) => {
    const blocks = selectedBlocks(state);
    if (blocks === null || blocks.depth < zoomDepth(state, state.selection.$from)) return false;
    const { parent } = blocks;
    const first = parent.type.name === 'item' ? 1 : 0;
    if (direction === 'up' ? blocks.start <= first : blocks.end >= parent.childCount) return false;
    if (dispatch) {
      // The sibling moves rather than the selected blocks, so their DOM and the caret stay put.
      if (direction === 'up') {
        const sibling = parent.child(blocks.start - 1);
        const tr = state.tr
          .delete(blocks.from - sibling.nodeSize, blocks.from)
          .insert(blocks.to - sibling.nodeSize, sibling);
        dispatch(shifted(tr, state, -sibling.nodeSize).scrollIntoView());
      } else {
        const sibling = parent.child(blocks.end);
        const tr = state.tr
          .delete(blocks.to, blocks.to + sibling.nodeSize)
          .insert(blocks.from, sibling);
        dispatch(shifted(tr, state, sibling.nodeSize).scrollIntoView());
      }
    }
    return true;
  };

export const moveUp: Command = move('up');
export const moveDown: Command = move('down');

/**
 * Enter (interaction.md: "New block below, splits at caret"). An empty block without children
 * comes out one level, as in other outliners. At the end of a block whose children show, the new
 * block becomes its first child; otherwise it follows the block. In the middle, the text before
 * the caret becomes a block of its own above, so the block keeps its ID, its children and their
 * collapsed state. In a zoomed block's own line the new block is always its first child.
 */
export const enter: Command = (state, dispatch) => {
  if (state.selection.empty && outdentsEmpty(state) && outdent(state, dispatch)) return true;
  const tr = state.tr;
  if (!state.selection.empty) tr.deleteSelection();
  const { $from } = tr.selection;
  const line = $from.parent;
  if (line.type.name !== 'line') return false;
  const depth = $from.depth - 1;
  const block = $from.node(depth);
  const blockPos = $from.before(depth);
  const lineEnd = $from.after($from.depth);
  const opened = block.childCount > 1 && block.attrs['collapsed'] !== true;
  const atEnd = $from.parentOffset === line.content.size;
  const newBlock = (text?: Fragment, type?: unknown): PmNode =>
    block.type.create(type === undefined ? null : { type }, line.type.create(null, text));
  let caret: number;
  if (depth === zoomDepth(state, $from) || (atEnd && opened)) {
    tr.insert(lineEnd, newBlock());
    caret = lineEnd + 2;
  } else if (atEnd) {
    const after = blockPos + block.nodeSize;
    tr.insert(after, newBlock());
    caret = after + 2;
  } else {
    const head = line.content.cut(0, $from.parentOffset);
    const above = head.size === 0 ? newBlock() : newBlock(head, block.attrs['type']);
    tr.delete(blockPos + 2, $from.pos).insert(blockPos, above);
    caret = blockPos + above.nodeSize + 2;
  }
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, caret)).scrollIntoView());
  return true;
};

/** The caret is in an empty block without children, below another block. */
function outdentsEmpty(state: EditorState): boolean {
  const { $from } = state.selection;
  if ($from.parent.type.name !== 'line' || $from.parent.content.size > 0) return false;
  const block = $from.node($from.depth - 1);
  return block.childCount === 1 && $from.node($from.depth - 2).type.name === 'item';
}

/** The block whose line ends where a reader's eye goes before `node`'s: the last one shown. */
function lastShown(node: PmNode, pos: number): { node: PmNode; pos: number } {
  let current = { node, pos };
  for (;;) {
    const { node: block } = current;
    if (block.childCount < 2 || block.attrs['collapsed'] === true) return current;
    let offset = 1;
    for (let index = 0; index < block.childCount - 1; index++) {
      offset += block.child(index).nodeSize;
    }
    current = { node: block.child(block.childCount - 1), pos: current.pos + offset };
  }
}

/**
 * The block whose line starts at `$start` joins the last block shown above it: its text goes to
 * the end of that block's line, its children take its place (one level up), an empty block simply
 * goes. Null for the first block of the sketch or of a zoom, whose block above is hidden.
 */
function joinUp(state: EditorState, $start: ResolvedPos): Transaction | null {
  const depth = $start.depth - 1;
  if (depth <= zoomDepth(state, $start)) return null;
  const block = $start.node(depth);
  const parent = $start.node(depth - 1);
  const index = $start.index(depth - 1);
  const nested = parent.type.name === 'item';
  if (!nested && index === 0) return null;
  const blockPos = $start.before(depth);
  const parentStart = $start.start(depth - 1);
  let target: { node: PmNode; pos: number };
  if (nested && index === 1) {
    target = { node: parent, pos: parentStart - 1 };
  } else {
    let offset = 0;
    for (let sibling = 0; sibling < index - 1; sibling++) offset += parent.child(sibling).nodeSize;
    target = lastShown(parent.child(index - 1), parentStart + offset);
  }
  const targetLine = target.node.firstChild;
  if (targetLine === null) return null;
  const joinAt = target.pos + 1 + targetLine.nodeSize - 1;
  const line = block.firstChild;
  const children = block.content.cut(line?.nodeSize ?? 0);
  const tr = state.tr.replaceWith(blockPos, blockPos + block.nodeSize, children);
  if (line !== null && line.content.size > 0) tr.insert(joinAt, line.content);
  return tr.setSelection(TextSelection.create(tr.doc, joinAt));
}

/** Backspace at the start of a block (interaction.md: "Merge with previous block"). */
export const joinBackward: Command = (state, dispatch) => {
  const { selection } = state;
  const { $from } = selection;
  if (!selection.empty || $from.parent.type.name !== 'line' || $from.parentOffset > 0) return false;
  const tr = joinUp(state, $from);
  if (tr === null) return false;
  dispatch?.(tr.scrollIntoView());
  return true;
};

/** Where the line of the next block shown below starts, inside the zoom; null at the end. */
function nextShownLine(state: EditorState, $at: ResolvedPos): number | null {
  const depth = $at.depth - 1;
  const block = $at.node(depth);
  if (block.childCount > 1 && block.attrs['collapsed'] !== true) return $at.after($at.depth) + 2;
  const floor = zoomDepth(state, $at);
  for (let level = depth; level > floor; level--) {
    if ($at.index(level - 1) + 1 < $at.node(level - 1).childCount) return $at.after(level) + 2;
  }
  return null;
}

/**
 * Delete at the end of a block: the next block shown joins it, as Backspace at that block's start
 * would. A collapsed block's hidden children are never pulled into its line.
 */
export const joinForward: Command = (state, dispatch) => {
  const { selection } = state;
  const { $from } = selection;
  if (!selection.empty || $from.parent.type.name !== 'line') return false;
  if ($from.parentOffset < $from.parent.content.size) return false;
  const next = nextShownLine(state, $from);
  if (next === null) return false;
  const tr = joinUp(state, state.doc.resolve(next));
  if (tr === null) return false;
  dispatch?.(tr.scrollIntoView());
  return true;
};
