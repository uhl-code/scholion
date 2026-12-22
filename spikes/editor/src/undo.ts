// Undo as data-model.md configured it before M00-11f (prose/history.ts): Loro's UndoManager for the local peer with a merge interval
// of 500 ms, so that typing becomes one step per pause, and every command an undo group of its own,
// because within the interval Loro merges a commit into the group before it (M00-10c).
// loro-prosemirror opens no groups and creates its manager without an interval; Alt+↑ right after
// typing was undone together with the typing, and a whole quick session in one step.
// loro-prosemirror commits while the transaction is dispatched, so the group spans the commit.
import type { Command } from '@tiptap/pm/state';
import { type LoroDoc, UndoManager } from 'loro-crdt/web';
import { redo, undo } from 'loro-prosemirror';

export const MERGE_INTERVAL_MS = 500;

export const createUndoManager = (doc: LoroDoc): UndoManager =>
  new UndoManager(doc, { mergeInterval: MERGE_INTERVAL_MS });

export function grouped(manager: UndoManager, command: Command): Command {
  return (state, dispatch, view) => {
    if (dispatch === undefined) return command(state, dispatch, view);
    manager.groupStart();
    try {
      return command(state, dispatch, view);
    } finally {
      manager.groupEnd();
    }
  };
}

/** Every key's command in a group of its own; undo and redo stay as they are. */
export const groupedKeys = (
  manager: UndoManager,
  keys: Readonly<Record<string, Command>>,
): Record<string, Command> =>
  Object.fromEntries(
    Object.entries(keys).map(([key, command]) => [
      key,
      command === undo || command === redo ? command : grouped(manager, command),
    ]),
  );
