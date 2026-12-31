// What a binding of our own between an editor and Loro has to get right whatever its content looks
// like in Loro (M00-11k, M00-11l). Local transactions are written once the view has them; every
// other change – another device, an undo, a command elsewhere – arrives as an event and becomes a
// transaction. Loro 1.21 reports a change before the call that made it returns, so the two never
// drift apart. Should they do so all the same, or drawing or writing fail, the binding stops and
// says so: every further change could end up in the wrong place.
import { type EditorState, Plugin, type PluginKey, type Transaction } from '@tiptap/pm/state';
import type { LoroEventBatch } from 'loro-crdt/web';

/** A local transaction on its way to Loro. The next one links to it until it is written. */
export interface Pending<Told> {
  readonly tr: Transaction;
  /** What Loro had told last when the author made it. */
  readonly told: Told;
  earlier: Pending<Told> | undefined;
  isWritten: boolean;
}

export interface BindingState<Told> {
  readonly told: Told;
  readonly pending: Pending<Told> | undefined;
}

export interface LoroBinding<Told> {
  readonly key: PluginKey<BindingState<Told>>;
  readonly container: { subscribe(listener: (batch: LoroEventBatch) => void): () => void };
  /** What the editor has to know about the form of its content in Loro beside the document. */
  readonly init: (state: EditorState) => Told;
  /** The same once a local change is written. */
  readonly afterWrite: Told;
  /** The transaction for a change in Loro; it carries what is told as the meta of `key`. */
  readonly read: (state: EditorState, event: LoroEventBatch) => Transaction;
  /** Whether a local transaction may take place at all; the editor drops it otherwise. */
  readonly mayChange?: (tr: Transaction) => boolean;
  /** Writes local transactions and commits them. */
  readonly write: (pending: readonly Pending<Told>[], state: EditorState) => void;
  /** Called before a local change is written, while Loro still says what `state` says. */
  readonly beforeWrite?: ((state: EditorState) => void) | undefined;
  /** The binding has stopped; its owner takes care that nobody types what is not stored. */
  readonly onBroken?: ((error: unknown) => void) | undefined;
}

const isUnwritten = <Told>({ key }: LoroBinding<Told>, state: EditorState): boolean =>
  key.getState(state)?.pending?.isWritten === false;

/** The transaction for a change in Loro that did not come from this editor. */
export function foreignTransaction<Told>(
  binding: LoroBinding<Told>,
  state: EditorState,
  event: LoroEventBatch,
): Transaction {
  // Its places are Loro's, which does not have the author's change yet.
  if (isUnwritten(binding, state)) throw new Error('a change arrived before one not written yet');
  return binding.read(state, event);
}

/** Writes the local transactions that `state` has and Loro does not. */
export function writePending<Told>(binding: LoroBinding<Told>, state: EditorState): void {
  const pending: Pending<Told>[] = [];
  for (let one = binding.key.getState(state)?.pending; one?.isWritten === false;) {
    pending.unshift(one);
    one = one.earlier;
  }
  if (pending.length === 0) return;
  binding.write(pending, state);
  for (const one of pending) {
    one.isWritten = true;
    // Or the chain would keep every transaction since the editor opened.
    one.earlier = undefined;
  }
}

export function bindingPlugin<Told>(binding: LoroBinding<Told>): Plugin<BindingState<Told>> {
  const { key, container, onBroken } = binding;
  let isWriting = false;
  let isBroken = false;
  const guard = (run: () => void): void => {
    if (isBroken) return;
    try {
      run();
    } catch (error) {
      isBroken = true;
      if (!onBroken) throw error;
      onBroken(error);
    }
  };
  return new Plugin<BindingState<Told>>({
    key,
    // Once broken, nothing changes any more, not by a gesture or a button either: it would stand on
    // screen and nowhere else.
    filterTransaction: (tr) =>
      !tr.docChanged ||
      (!isBroken && (tr.getMeta(key) !== undefined || (binding.mayChange?.(tr) ?? true))),
    state: {
      init: (_, state) => ({ told: binding.init(state), pending: undefined }),
      apply: (tr, state) => {
        const meta = tr.getMeta(key) as { readonly told: Told } | undefined;
        if (meta) return { told: meta.told, pending: state.pending };
        if (!tr.docChanged) return state;
        const { told, pending: earlier } = state;
        return { told: binding.afterWrite, pending: { tr, told, earlier, isWritten: false } };
      },
    },
    view: (view) => {
      const unsubscribe = container.subscribe((event) => {
        if (isWriting) return;
        guard(() => {
          view.dispatch(foreignTransaction(binding, view.state, event));
        });
      });
      return {
        update: ({ state }, previous) => {
          if (!isUnwritten(binding, state)) return;
          guard(() => {
            binding.beforeWrite?.(previous);
            isWriting = true;
            try {
              writePending(binding, state);
            } finally {
              isWriting = false;
            }
          });
        },
        destroy: unsubscribe,
      };
    },
  });
}
