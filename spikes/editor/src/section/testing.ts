// Devices for the tests of the section text (M00-11k).
import type { Node, Schema } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import type { LoroDoc, LoroText } from 'loro-crdt/web';
import { bindingPlugin } from '../loro-binding.ts';
import { BoundDevice } from '../testing/bound-device.ts';
import { sectionOf } from './binding.ts';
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

export class Device extends BoundDevice<{ readonly bare: boolean }> {
  readonly text: LoroText;

  constructor(doc: LoroDoc, random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array) {
    configureText(doc);
    const text = doc.getText(SECTION);
    const binding = sectionOf({ doc, text });
    super(
      doc,
      binding,
      EditorState.create({
        doc: readSection(schema, text.toDelta()).doc,
        plugins: [bindingPlugin(binding), paragraphIds(random)],
      }),
    );
    this.text = text;
  }

  /** The section as Loro has it, read anew. */
  stored(): Node {
    return readSection(schema, this.text.toDelta()).doc;
  }
}
