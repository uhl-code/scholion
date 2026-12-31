// Devices for the tests of the sketch tree (M00-11l).
import type { Node, Schema } from '@tiptap/pm/model';
import { type Command, EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import { UndoManager, type LoroDoc } from 'loro-crdt';
import { collapsePlugin } from '../collapse.ts';
import { bindingPlugin } from '../loro-binding.ts';
import { sketchSchema } from '../schema.ts';
import { structurePlugin } from '../structure.ts';
import { BoundDevice } from '../testing/bound-device.ts';
import { zoomPlugin } from '../zoom.ts';
import { positionOf, sketchIds, sketchOf } from './binding.ts';
import { SketchTree } from './tree.ts';

export const SKETCH = 'sketch:sec-0000000a';
export const schema: Schema = sketchSchema();

/** The outline as one line: `one(two, three), four`. */
export function shown(doc: Node): string {
  const blocks: string[] = [];
  doc.forEach((item) => {
    if (item.type.name !== 'item') return;
    const children = shown(item);
    blocks.push((item.firstChild?.textContent ?? '') + (children === '' ? '' : `(${children})`));
  });
  return blocks.join(', ');
}

export class Device extends BoundDevice<true> {
  readonly sketch: SketchTree;
  readonly history: UndoManager;

  constructor(doc: LoroDoc, random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array) {
    const sketch = new SketchTree(doc, doc.getTree(SKETCH));
    const binding = sketchOf({ sketch });
    super(
      doc,
      binding,
      EditorState.create({
        doc: sketch.read(schema),
        plugins: [
          bindingPlugin(binding),
          sketchIds(random),
          structurePlugin(),
          zoomPlugin(),
          collapsePlugin(),
        ],
      }),
    );
    this.sketch = sketch;
    this.history = new UndoManager(doc, { mergeInterval: 0, excludeOriginPrefixes: ['sys:'] });
  }

  /** Applies a transaction and writes it, as one undo step. */
  override dispatch(tr: Transaction): void {
    this.history.groupStart();
    super.dispatch(tr);
    this.history.groupEnd();
  }

  /** Puts the caret `offset` letters into block `id` and runs a command there. */
  run(id: string, offset: number, command: Command): boolean {
    this.caret(id, offset);
    return command(this.state, (tr) => {
      this.dispatch(tr);
    });
  }

  caret(id: string, offset: number): void {
    const position = positionOf(this.state.doc, { id, offset });
    if (position === undefined) throw new Error(`no block ${id}`);
    this.apply(this.state.tr.setSelection(TextSelection.create(this.state.doc, position)));
  }

  type(id: string, offset: number, text: string): void {
    this.caret(id, offset);
    this.dispatch(this.state.tr.insertText(text));
  }

  /** The sketch as Loro has it, read anew. */
  stored(): Node {
    return new SketchTree(this.doc, this.sketch.tree).read(schema);
  }
}
