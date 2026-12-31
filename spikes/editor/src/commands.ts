// The outliner's keys (interaction.md, "Sketch"). The structural edits are the sketch's own
// (edits.ts): prosemirror-flat-list's commands assume a looser schema (ADR-0004, gaps). Each key
// is a plain ProseMirror command, so tests run it on an EditorState.
import { type Command, Selection } from '@tiptap/pm/state';
import { collapse, expand } from './collapse.ts';
import { enter, indent, joinBackward, joinForward, moveDown, moveUp, outdent } from './edits.ts';
import { findBlock, leaveZoom, zoomedId, zoomIntoBlock } from './zoom.ts';

export { enter, indent, joinBackward, joinForward, moveDown, moveUp, outdent };

/**
 * Ctrl+Home / Ctrl+End: the start of the first line shown, the end of the last; inside a zoom, of
 * the zoomed block. Chromium's own Ctrl+Home stops at a first block's toggle, which is not text.
 * A last block's hidden children are left to collapsePlugin, which brings the caret to its line.
 */
const toEdge =
  (edge: 'start' | 'end'): Command =>
  (state, dispatch) => {
    const id = zoomedId(state);
    const root = id === null ? null : findBlock(state.doc, id);
    const from = root === null ? 0 : root.pos;
    const to = root === null ? state.doc.content.size : root.pos + root.node.nodeSize;
    const selection =
      edge === 'start'
        ? Selection.findFrom(state.doc.resolve(from), 1, true)
        : Selection.findFrom(state.doc.resolve(to), -1, true);
    if (selection === null) return false;
    dispatch?.(state.tr.setSelection(selection).scrollIntoView());
    return true;
  };

/** Apple devices, where Mod is Cmd and Cmd+Y is not redo (interaction.md). */
const apple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform);

const KEYS: Readonly<Record<string, Command>> = {
  Enter: enter,
  Backspace: joinBackward,
  Delete: joinForward,
  Tab: indent,
  'Shift-Tab': outdent,
  'Alt-ArrowUp': moveUp,
  'Alt-ArrowDown': moveDown,
  'Ctrl-Home': toEdge('start'),
  'Ctrl-End': toEdge('end'),
  'Mod-ArrowUp': collapse,
  'Mod-ArrowDown': expand,
  'Mod-Shift-.': zoomIntoBlock,
  Escape: leaveZoom,
};

export interface Steps {
  readonly undo: Command;
  readonly redo: Command;
  /** Makes a command an undo step of its own. */
  readonly step: (command: Command) => Command;
}

/** Keys of interaction.md; Mod is Ctrl, or Cmd on Apple devices. */
export const sketchKeys = ({ undo, redo, step }: Steps): Record<string, Command> => ({
  ...Object.fromEntries(Object.entries(KEYS).map(([key, command]) => [key, step(command)])),
  'Mod-z': undo,
  'Mod-Shift-z': redo,
  ...(apple ? {} : { 'Mod-y': redo }),
});
