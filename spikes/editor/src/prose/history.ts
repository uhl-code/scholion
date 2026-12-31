// Undo steps of the prose editor (M00-11f, ADR-0003). Loro's merge interval counts from a step's
// first change, so steady typing was cut every 500 ms, inside words too, and a paragraph break or a
// citation inserted within the interval was undone together with the words around it. Here every
// change belongs to an undo group instead: typing at the caret goes on with the open one until a new
// word starts or a pause (interaction.md), any other change has a group of its own. A composition is
// one step however long the author looks for the right characters (M00-11b).
//
// A Loro panic in undo ends the document's instance (data-model.md, Commands): the history then
// touches Loro no more and tells its owner, who opens the document again from storage.
import { type Command, Plugin, type Transaction } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';
import { type LoroDoc, UndoManager } from 'loro-crdt/web';
import { loroSyncPluginKey, redo, undo } from 'loro-prosemirror';

/** A pause that ends a typing step (interaction.md, "Undo, toasts and confirmations"). */
export const PAUSE_MS = 500;

/** Where a change left off and whether the text typed there began a word. */
interface Typed {
  /** The end of the change in the document after it. */
  readonly end: number;
  readonly startsWord: boolean;
}

/** Typing, or deleting, in one run of a paragraph next to `caret`; undefined for any other change. */
function typedAt(tr: Transaction, caret: number | undefined): Typed | undefined {
  const step = tr.steps[0];
  if (tr.steps.length !== 1 || !(step instanceof ReplaceStep)) return undefined;
  if (tr.getMeta('paste') === true || tr.getMeta('uiEvent') === 'cut') return undefined;
  const { from, to, slice } = step;
  const inserted = slice.content.firstChild;
  if (slice.openStart > 0 || slice.content.childCount > 1) return undefined;
  if (inserted !== null && !inserted.isText) return undefined;
  const $from = tr.before.resolve(from);
  if (!$from.parent.isTextblock || !$from.sameParent(tr.before.resolve(to))) return undefined;
  // An atom deleted is a change of its own, however it is deleted.
  const removed = tr.before.slice(from, to).content.content;
  if (
    removed.some((node) => node.isAtom && !node.isText) ||
    (caret !== undefined && from !== caret && to !== caret)
  )
    return undefined;
  const text = inserted?.text ?? '';
  const before = $from.nodeBefore?.text ?? ' ';
  // Not where an input method or a correction replaces the letters just typed.
  const startsWord = from === to && /^\S/u.test(text) && /\s$/u.test(before);
  return { end: from + text.length, startsWord };
}

/** What the history needs from the binding between Loro and the editor. */
export interface UndoBinding {
  /** What Loro told the editor, not the author's change. */
  readonly isForeign: (tr: Transaction) => boolean;
  readonly undo: Command;
  readonly redo: Command;
}

const loroProsemirror = (): UndoBinding => ({
  isForeign: (tr) => tr.getMeta(loroSyncPluginKey) !== undefined,
  undo,
  redo,
});

export class ProseHistory {
  readonly manager: UndoManager;
  readonly #binding: UndoBinding;
  readonly #onBroken: ((error: unknown) => void) | undefined;
  #broken = false;
  /** A command or an undo is running; what the editor dispatches meanwhile belongs to it. */
  #busy = false;
  /**
   * Where typing would go on with the open group, and when it last did; the composition it belongs
   * to goes on wherever it stands, also after it has replaced a selection across paragraphs.
   */
  #typing:
    | { readonly end: number | undefined; readonly at: number; readonly composition: unknown }
    | undefined;
  #open = false;

  constructor(
    doc: LoroDoc,
    onBroken?: (error: unknown) => void,
    bindingOf: (manager: UndoManager) => UndoBinding = loroProsemirror,
  ) {
    this.#onBroken = onBroken;
    // No merging by time: every change is in a group.
    this.manager = new UndoManager(doc, { mergeInterval: 0, excludeOriginPrefixes: ['sys:'] });
    this.#binding = bindingOf(this.manager);
  }

  /** Runs a command, in the editor or elsewhere in the document, as one undo step. */
  command<T>(run: () => T): T {
    this.#begin();
    this.#busy = true;
    try {
      return run();
    } finally {
      this.#busy = false;
      this.#end();
    }
  }

  readonly undo: Command = (state, dispatch, view) =>
    dispatch
      ? this.#perform(() => this.#binding.undo(state, dispatch, view))
      : !this.#broken && this.#binding.undo(state);
  readonly redo: Command = (state, dispatch, view) =>
    dispatch
      ? this.#perform(() => this.#binding.redo(state, dispatch, view))
      : !this.#broken && this.#binding.redo(state);

  /**
   * Opens the group a transaction belongs to. It stands before the binding's plugin, which commits
   * to Loro while the transactions of one dispatch are applied, after this one.
   */
  plugin(): Plugin {
    return new Plugin({
      state: {
        init: () => null,
        apply: (tr) => {
          if (tr.docChanged) this.#changed(tr);
          return null;
        },
      },
    });
  }

  free(): void {
    if (!this.#broken) this.manager.free();
  }

  /** Touches Loro no more and tells the owner: after its panic, or when the binding gave up. */
  break(error: unknown): void {
    if (this.#broken) return;
    this.#broken = true;
    // loro-prosemirror takes its callbacks back when the editor closes; the manager would throw.
    this.manager.setOnPush = () => undefined;
    this.manager.setOnPop = () => undefined;
    this.#onBroken?.(error);
  }

  #changed(tr: Transaction): void {
    if (this.#busy || this.#broken) return;
    const { isForeign } = this.#binding;
    const root = tr.getMeta('appendedTransaction') as Transaction | undefined;
    // What Loro told the editor: another device's change, which may have ended the group.
    if (isForeign(tr)) {
      this.#end();
      return;
    }
    // Appended to a local change: part of its step.
    if (root !== undefined && !isForeign(root)) return;
    const typing = this.#typing;
    const typed = typedAt(tr, undefined);
    // ProseMirror numbers the compositions and marks the transactions each one makes.
    const composition: unknown = tr.getMeta('composition');
    const goesOn =
      typing !== undefined &&
      ((composition !== undefined && composition === typing.composition) ||
        (typing.end !== undefined &&
          tr.time - typing.at < PAUSE_MS &&
          typedAt(tr, typing.end)?.startsWord === false));
    if (!goesOn) this.#begin();
    this.#typing =
      typed === undefined && composition === undefined
        ? undefined
        : { end: typed?.end, at: tr.time, composition };
  }

  #begin(): void {
    this.#end();
    this.manager.groupStart();
    this.#open = true;
  }

  #end(): void {
    if (this.#open && !this.#broken) this.manager.groupEnd();
    this.#open = false;
    this.#typing = undefined;
  }

  #perform(run: () => boolean): boolean {
    if (this.#broken) return false;
    this.#end();
    this.#busy = true;
    try {
      return run();
    } catch (error) {
      this.break(error);
      return true;
    } finally {
      this.#busy = false;
    }
  }
}
