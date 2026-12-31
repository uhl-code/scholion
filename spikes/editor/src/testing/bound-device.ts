// A device for tests of our own bindings (M00-11k, M00-11l) that need no page: an editor state
// without a view, its Loro document, and what the binding's plugin does between the two.
import type { EditorState, Transaction } from '@tiptap/pm/state';
import type { LoroDoc } from 'loro-crdt/web';
import { foreignTransaction, type LoroBinding, writePending } from '../loro-binding.ts';

export class BoundDevice<Told> {
  readonly doc: LoroDoc;
  readonly binding: LoroBinding<Told>;
  state: EditorState;
  #isWriting = false;

  constructor(doc: LoroDoc, binding: LoroBinding<Told>, state: EditorState) {
    this.doc = doc;
    this.binding = binding;
    this.state = state;
    binding.container.subscribe((event) => {
      if (!this.#isWriting) this.apply(foreignTransaction(binding, this.state, event));
    });
  }

  /** Applies a transaction and writes it to Loro. */
  dispatch(tr: Transaction): void {
    this.apply(tr);
    this.#isWriting = true;
    try {
      writePending(this.binding, this.state);
    } finally {
      this.#isWriting = false;
    }
  }

  /** Applies a transaction and leaves it to the next one to write it. */
  apply(tr: Transaction): void {
    this.state = this.state.apply(tr);
  }
}

/** Each device gets what the other has. */
export function sync(a: { readonly doc: LoroDoc }, b: { readonly doc: LoroDoc }): void {
  const fromA = a.doc.export({ mode: 'update', from: b.doc.oplogVersion() });
  const fromB = b.doc.export({ mode: 'update', from: a.doc.oplogVersion() });
  a.doc.import(fromB);
  b.doc.import(fromA);
}
