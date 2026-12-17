// Collapse and expand a block's children: Mod+↑/↓ for the block the caret is in, the toggle button
// for the block it belongs to. `collapsed` is an attribute of the block in the document
// (editor.md), so it reaches the user's other devices – and a collapse from there, or from undo,
// must not leave the caret in children nobody sees (collapsePlugin).
import type { ResolvedPos } from '@tiptap/pm/model';
import { type Command, Plugin, type Transaction, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { zoomedId } from './zoom.ts';

/** Depth of the innermost block around a position, or -1. */
export function itemDepth($pos: ResolvedPos): number {
  for (let depth = $pos.depth; depth > 0; depth--) {
    if ($pos.node(depth).type.name === 'item') return depth;
  }
  return -1;
}

/** A block has children when it holds more than its line. */
const hasChildren = (childCount: number): boolean => childCount >= 2;

/** Moves a caret that a collapse would hide into the collapsed block's own line. */
function keepCaretVisible(tr: Transaction, blockPos: number): void {
  const block = tr.doc.nodeAt(blockPos);
  const line = block?.firstChild;
  if (block === null || line === null || line === undefined) return;
  const lineEnd = blockPos + 1 + line.nodeSize;
  const blockEnd = blockPos + block.nodeSize;
  const { from, to } = tr.selection;
  if (to > lineEnd && from < blockEnd) {
    tr.setSelection(
      TextSelection.create(tr.doc, Math.min(Math.max(from, blockPos + 2), lineEnd - 1)),
    );
  }
}

function setCollapsed(tr: Transaction, blockPos: number, collapsed: boolean): boolean {
  const block = tr.doc.nodeAt(blockPos);
  if (block?.type.name !== 'item' || !hasChildren(block.childCount)) return false;
  if (block.attrs['collapsed'] === collapsed) return false;
  tr.setNodeAttribute(blockPos, 'collapsed', collapsed);
  if (collapsed) keepCaretVisible(tr, blockPos);
  return true;
}

/**
 * Unlike flat-list's toggle, which climbs to the nearest block that has children, a block without
 * children does nothing: Mod+↑ in a leaf would otherwise hide the block the caret is in.
 */
const atCaret =
  (collapsed: boolean): Command =>
  (state, dispatch) => {
    const { $from } = state.selection;
    const depth = itemDepth($from);
    // The zoomed block shows its children whatever its state, so a collapse there would show nothing.
    if (depth < 0 || $from.node(depth).attrs['id'] === zoomedId(state)) return false;
    const tr = state.tr;
    if (!setCollapsed(tr, $from.before(depth), collapsed)) return false;
    dispatch?.(tr.scrollIntoView());
    return true;
  };

export const collapse: Command = atCaret(true);
export const expand: Command = atCaret(false);

/** The toggle button's action, for the block at `pos`. */
export function setCollapsedAt(view: EditorView, pos: number, collapsed: boolean): void {
  const tr = view.state.tr;
  if (setCollapsed(tr, pos, collapsed)) view.dispatch(tr);
}

/**
 * Where a position shows: at the end of the line of the outermost collapsed block hiding it. In a
 * zoom only blocks inside the zoomed one count; the zoom plugin keeps the caret in there, and the
 * two plugins must never pull it in turns.
 */
function shown($pos: ResolvedPos, zoomed: string | null): number {
  let floor = 0;
  for (let depth = 1; depth <= $pos.depth; depth++) {
    if (zoomed !== null && $pos.node(depth).attrs['id'] === zoomed) floor = depth;
  }
  for (let depth = floor + 1; depth < $pos.depth; depth++) {
    const node = $pos.node(depth);
    const hidden =
      node.type.name === 'item' && node.attrs['collapsed'] === true && $pos.index(depth) > 0;
    if (hidden) return $pos.start(depth) + (node.firstChild?.nodeSize ?? 1) - 1;
  }
  return $pos.pos;
}

/** Takes the selection out of collapsed children after every change, wherever it came from. */
export function collapsePlugin(): Plugin {
  return new Plugin({
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((tr) => tr.docChanged || tr.selectionSet)) return null;
      const { selection, doc } = state;
      const zoomed = zoomedId(state);
      const anchor = shown(doc.resolve(selection.anchor), zoomed);
      const head = shown(doc.resolve(selection.head), zoomed);
      if (anchor === selection.anchor && head === selection.head) return null;
      return state.tr.setSelection(TextSelection.create(doc, anchor, head));
    },
  });
}
