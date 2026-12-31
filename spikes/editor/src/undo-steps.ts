// Undo and redo for an editor whose content lies in Loro texts with a binding of our own: a section
// that is one text (section/, M00-11k), a sketch with a text per block (outline/, M00-11l). What an
// undo changes reaches the editor like any other change (the bindings); left to do here is the
// selection, which each step carries as Loro cursors: where it was before the change, and, for redo,
// where it was when the author pressed undo.
//
// The undo manager has one place for what a step carries, and it belongs to the command layer
// (data-model.md, Commands), which names its commands there and keeps sentence anchors. So the
// selection goes in beside what the owner of the stack hands over, and the owner gets that back.
//
// Loro 1.21 moves such a cursor one place too far for every character outside the BMP that another
// device typed in front of it (ADR-0003, M00-10d). So a step also carries the characters behind each
// cursor, and the place is corrected where they stand that much further to the front.
import { type Command, type EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import type { ContainerID, Cursor, LoroDoc, LoroText, UndoManager, Value } from 'loro-crdt/web';
import type { UndoBinding } from './prose/history.ts';

/** Enough to tell places apart that lie a few characters from each other. */
const CARRIED = 12;

/** The place among those Loro may have meant at which `behind` stands; Loro's own if none does. */
function corrected(text: string, place: number, behind: string): number {
  const outsideBmp = text.slice(0, place).match(/[\u{10000}-\u{10FFFF}]/gu)?.length ?? 0;
  for (let shift = 0; shift <= outsideBmp; shift += 1)
    if (text.startsWith(behind, place - shift)) return place - shift;
  return place;
}

/** Where the editor's positions lie in Loro's texts. */
export interface Places {
  readonly inLoro: (
    state: EditorState,
    position: number,
  ) => { readonly text: LoroText; readonly offset: number } | undefined;
  readonly inEditor: (state: EditorState, text: ContainerID, offset: number) => number | undefined;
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

export interface UndoStepsOptions {
  readonly manager: UndoManager;
  readonly doc: LoroDoc;
  readonly places: Places;
  /** What Loro told the editor, not the author's change. */
  readonly isForeign: (tr: Transaction) => boolean;
  readonly owner?: StepOwner;
}

export class UndoSteps implements UndoBinding {
  readonly isForeign: (tr: Transaction) => boolean;
  readonly undo: Command;
  readonly redo: Command;
  readonly #doc: LoroDoc;
  readonly #places: Places;
  /** The selection before the change that is being written. */
  #before: Place[] = [];
  #restored: Place[] = [];

  constructor({ manager, doc, places, isForeign, owner = NOBODY }: UndoStepsOptions) {
    this.#doc = doc;
    this.#places = places;
    this.isForeign = isForeign;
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
        // The view has the change by now.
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

  /** Takes the selection of `state`, while Loro still says what `state` says. */
  remember(state: EditorState): void {
    const { anchor, head } = state.selection;
    this.#before = [anchor, head].flatMap((position) => {
      const place = this.#places.inLoro(state, position);
      const cursor = place?.text.getCursor(place.offset);
      if (!place || !cursor) return [];
      const end = Math.min(place.offset + CARRIED, place.text.length);
      return [{ cursor, behind: place.text.slice(place.offset, end) }];
    });
  }

  #select(state: EditorState, dispatch: (tr: Transaction) => void): void {
    const [anchor, head] = this.#restored.map(({ cursor, behind }) => {
      const place = this.#doc.getCursorPos(cursor);
      if (!place) return undefined;
      const id = cursor.containerId();
      const offset = corrected(this.#doc.getText(id).toString(), place.offset, behind);
      const position = this.#places.inEditor(state, id, offset);
      return position === undefined ? undefined : state.doc.resolve(position);
    });
    if (anchor === undefined || head === undefined) return;
    dispatch(state.tr.setSelection(TextSelection.between(anchor, head)).scrollIntoView());
  }
}
