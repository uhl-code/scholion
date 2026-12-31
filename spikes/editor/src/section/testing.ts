// Devices for the tests of the section text (M00-11k): an editor state without a view, its Loro
// document, and what the plugin's view does between the two.
import type { Node, Schema } from '@tiptap/pm/model';
import { EditorState, type Transaction } from '@tiptap/pm/state';
import type { LoroDoc, LoroText } from 'loro-crdt/web';
import { foreignTransaction, sectionBinding, writePending } from './binding.ts';
import { paragraphIds } from './ids.ts';
import { sectionSchema } from './schema.ts';
import { configureText, readSection } from './text.ts';

export const SECTION = 'prose:sec-0000000a';
export const schema: Schema = sectionSchema();

/** The section as one line: `|` before a paragraph with a line feed in Loro, atoms as `[name]`. */
export const shown = (doc: Node): string =>
  doc.children
    .map((paragraph) =>
      paragraph.children.map((node) => node.text ?? `[${node.type.name}]`).join(''),
    )
    .join('|');

export class Device {
  readonly doc: LoroDoc;
  readonly text: LoroText;
  state: EditorState;
  #isWriting = false;

  constructor(doc: LoroDoc, random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array) {
    this.doc = doc;
    configureText(doc);
    this.text = doc.getText(SECTION);
    this.state = EditorState.create({
      doc: readSection(schema, this.text.toDelta()).doc,
      plugins: [sectionBinding({ doc, text: this.text }), paragraphIds(random)],
    });
    this.text.subscribe(({ events }) => {
      if (this.#isWriting) return;
      for (const { diff } of events)
        if (diff.type === 'text') this.#apply(foreignTransaction(this.state, this.text, diff.diff));
    });
  }

  dispatch(tr: Transaction): void {
    this.#apply(tr);
    this.#isWriting = true;
    writePending({ doc: this.doc, text: this.text }, this.state);
    this.#isWriting = false;
  }

  /** The section as Loro has it, read anew. */
  stored(): Node {
    return readSection(schema, this.text.toDelta()).doc;
  }

  #apply(tr: Transaction): void {
    this.state = this.state.apply(tr);
  }
}

export function sync(a: Device, b: Device): void {
  const fromA = a.doc.export({ mode: 'update', from: b.doc.oplogVersion() });
  const fromB = b.doc.export({ mode: 'update', from: a.doc.oplogVersion() });
  a.doc.import(fromB);
  b.doc.import(fromA);
}
