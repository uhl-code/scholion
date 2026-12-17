// Zoom into a block (principles-and-layout.md, "Sketch"): only the block and its children stay
// visible, a breadcrumb names the way there, Esc leaves. Zoom is view state of this device, so it
// lives in a plugin, never in the document. Everything outside the block is hidden by node
// decorations, and the caret is kept inside it.
import type { Node as PmNode } from '@tiptap/pm/model';
import {
  type Command,
  type EditorState,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
} from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

interface ZoomState {
  readonly id: string | null;
}

export const zoomKey = new PluginKey<ZoomState>('sketchZoom');

/** Where a block is, or nothing. */
export function findBlock(doc: PmNode, id: string): { pos: number; node: PmNode } | null {
  let found: { pos: number; node: PmNode } | null = null;
  doc.descendants((node, pos) => {
    if (found !== null) return false;
    if (node.type.name === 'item' && node.attrs['id'] === id) found = { pos, node };
    return found === null;
  });
  return found;
}

export const zoomedId = (state: EditorState): string | null => zoomKey.getState(state)?.id ?? null;

/** Ancestors of the zoomed block and the block itself, outermost first. */
export function zoomPath(state: EditorState): { id: string; text: string }[] {
  const id = zoomedId(state);
  if (id === null) return [];
  const block = findBlock(state.doc, id);
  if (block === null) return [];
  const $pos = state.doc.resolve(block.pos + 1);
  const path: { id: string; text: string }[] = [];
  for (let depth = 1; depth <= $pos.depth; depth++) {
    const node = $pos.node(depth);
    if (node.type.name === 'item') {
      path.push({ id: String(node.attrs['id']), text: node.firstChild?.textContent ?? '' });
    }
  }
  return path;
}

export const setZoom =
  (id: string | null): Command =>
  (state, dispatch) => {
    if (id !== null && findBlock(state.doc, id) === null) return false;
    if (dispatch) {
      const tr = state.tr.setMeta(zoomKey, { id } satisfies ZoomState);
      const block = id === null ? null : findBlock(state.doc, id);
      if (block !== null && !inside(block, state.selection)) {
        tr.setSelection(TextSelection.create(state.doc, block.pos + 2));
      }
      dispatch(tr.scrollIntoView());
    }
    return true;
  };

/** Mod+Shift+.: zoom into the block the caret is in. */
export const zoomIntoBlock: Command = (state, dispatch) => {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === 'item') return setZoom(String(node.attrs['id']))(state, dispatch);
  }
  return false;
};

/** Esc: leave the zoom; without a zoom the key is left to others. */
export const leaveZoom: Command = (state, dispatch) =>
  zoomedId(state) === null ? false : setZoom(null)(state, dispatch);

const inside = (block: { pos: number; node: PmNode }, selection: Selection): boolean =>
  selection.from > block.pos && selection.to < block.pos + block.node.nodeSize;

function decorations(state: EditorState): DecorationSet {
  const id = zoomedId(state);
  const block = id === null ? null : findBlock(state.doc, id);
  if (block === null) return DecorationSet.empty;
  const end = block.pos + block.node.nodeSize;
  const found: Decoration[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name !== 'item') return false;
    const nodeEnd = pos + node.nodeSize;
    if (pos === block.pos) {
      found.push(Decoration.node(pos, nodeEnd, { class: 'is-zoom-root' }));
      return false;
    }
    if (pos < block.pos && nodeEnd >= end) {
      // An ancestor: its line and bullet go, its children stay where the zoomed block is.
      found.push(Decoration.node(pos, nodeEnd, { class: 'is-zoom-ancestor' }));
      const line = node.firstChild;
      if (line !== null) {
        found.push(Decoration.node(pos + 1, pos + 1 + line.nodeSize, { class: 'is-zoom-hidden' }));
      }
      return true;
    }
    found.push(Decoration.node(pos, nodeEnd, { class: 'is-zoom-hidden' }));
    return false;
  });
  return DecorationSet.create(state.doc, found);
}

export function zoomPlugin(): Plugin<ZoomState> {
  return new Plugin<ZoomState>({
    key: zoomKey,
    state: {
      init: () => ({ id: null }),
      apply(tr, value, _old, state) {
        const meta = tr.getMeta(zoomKey) as ZoomState | undefined;
        const next = meta ?? value;
        // A block deleted here or on another device ends the zoom.
        if (next.id !== null && tr.docChanged && findBlock(state.doc, next.id) === null) {
          return { id: null };
        }
        return next;
      },
    },
    props: {
      decorations,
      attributes: (state): Record<string, string> =>
        zoomedId(state) === null ? {} : { 'data-zoomed': 'true' },
    },
    appendTransaction(_trs, _old, state) {
      const id = zoomedId(state);
      if (id === null) return null;
      const block = findBlock(state.doc, id);
      if (block === null || inside(block, state.selection)) return null;
      return state.tr.setSelection(Selection.near(state.doc.resolve(block.pos + 2)));
    },
  });
}
