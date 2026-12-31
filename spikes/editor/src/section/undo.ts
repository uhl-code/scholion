// Undo and redo for a section stored as one Loro text (M00-11k). What an undo changes reaches the
// editor like any other change of the text (binding.ts); left to do here is the selection, which
// each step carries as Loro cursors: where it was before the change, and, for redo, where it was
// when the author pressed undo.
//
// The undo manager has one place for what a step carries, and it belongs to the command layer
// (data-model.md, Commands), which names its commands there and keeps sentence anchors. So the
// selection goes in beside what the owner of the stack hands over, and the owner gets that back.
//
// Loro 1.21 moves such a cursor one place too far for every character outside the BMP that another
// device typed in front of it (ADR-0003, M00-10d). So a step also carries the characters behind each
// cursor, and the place is corrected where they stand that much further to the front.
import { type Command, type EditorState, TextSelection } from '@tiptap/pm/state';
import type { Cursor, LoroDoc, LoroText, UndoManager, Value } from 'loro-crdt/web';
import type { UndoBinding } from '../prose/history.ts';
import { isForeign, sectionKey } from './binding.ts';
import { offsetAt, positionAt } from './text.ts';

/** Enough to tell places apart that lie a few characters from each other. */
const CARRIED = 12;

/** The place among those Loro may have meant at which `behind` stands; Loro's own if none does. */
function corrected(text: string, place: number, behind: string): number {
  const outsideBmp = text.slice(0, place).match(/[\u{10000}-\u{10FFFF}]/gu)?.length ?? 0;
  for (let shift = 0; shift <= outsideBmp; shift += 1)
    if (text.startsWith(behind, place - shift)) return place - shift;
  return place;
}

interface Place {
  readonly cursor: Cursor;
  readonly behind: string;
}

/** What a step carries for the owner of the undo stack. */
export interface Carried {
  readonly value: Value;
  readonly cursors: Cursor[];
}

export interface StepOwner {
  /** Called for every new step. */
  readonly push: () => Carried;
  /** Called with a step that undo or redo takes, its cursors moved to where they are now. */
  readonly pop: (carried: Carried) => void;
}

const NOBODY: StepOwner = {
  push: () => ({ value: null, cursors: [] }),
  pop: () => undefined,
};

export class SectionUndo implements UndoBinding {
  readonly isForeign = isForeign;
  readonly undo: Command;
  readonly redo: Command;
  readonly #doc: LoroDoc;
  readonly #text: LoroText;
  /** The selection before the change that is being written. */
  #before: Place[] = [];
  #restored: Place[] = [];

  constructor(manager: UndoManager, doc: LoroDoc, text: LoroText, owner: StepOwner = NOBODY) {
    this.#doc = doc;
    this.#text = text;
    manager.setOnPush(() => {
      const { value, cursors } = owner.push();
      return {
        value: [value, ...this.#before.map(({ behind }) => behind)],
        cursors: [...this.#before.map(({ cursor }) => cursor), ...cursors],
      };
    });
    manager.setOnPop((_isUndo, { value, cursors }) => {
      const [owned = null, ...selection] = Array.isArray(value) ? value : [];
      this.#restored = selection.flatMap((behind, index) => {
        const cursor = cursors[index];
        return cursor && typeof behind === 'string' ? [{ cursor, behind }] : [];
      });
      owner.pop({ value: owned, cursors: cursors.slice(selection.length) });
    });
    const command =
      (can: () => boolean, run: () => boolean): Command =>
      (state, dispatch, view) => {
        if (!can()) return false;
        if (!dispatch) return true;
        this.remember(state);
        this.#restored = [];
        run();
        // The view has the text's change by now.
        if (view) this.#select(view.state, view.dispatch.bind(view));
        return true;
      };
    this.undo = command(
      () => manager.canUndo(),
      () => manager.undo(),
    );
    this.redo = command(
      () => manager.canRedo(),
      () => manager.redo(),
    );
  }

  /** Takes the selection of `state`, while the text still says what `state` says. */
  remember(state: EditorState): void {
    const bare = sectionKey.getState(state)?.bare;
    const { anchor, head } = state.selection;
    this.#before = [anchor, head].flatMap((position) => {
      const offset = offsetAt(state.doc, position, bare);
      const cursor = this.#text.getCursor(offset);
      const end = Math.min(offset + CARRIED, this.#text.length);
      return cursor ? [{ cursor, behind: this.#text.slice(offset, end) }] : [];
    });
  }

  #select(state: EditorState, dispatch: (tr: EditorState['tr']) => void): void {
    const bare = sectionKey.getState(state)?.bare;
    const text = this.#text.toString();
    const [anchor, head] = this.#restored.map(({ cursor, behind }) => {
      const place = this.#doc.getCursorPos(cursor);
      if (!place) return undefined;
      const offset = corrected(text, place.offset, behind);
      return state.doc.resolve(positionAt(state.doc, offset, bare));
    });
    if (anchor === undefined || head === undefined) return;
    dispatch(state.tr.setSelection(TextSelection.between(anchor, head)).scrollIntoView());
  }
}
