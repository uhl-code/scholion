// What the sketch editor needs from the way its blocks are stored: with loro-prosemirror in a Loro
// map (M00-11), or as nodes of a Loro tree with a binding of our own (outline/, M00-11l).
import type { JSONContent } from '@tiptap/core';
import type { Command, Plugin } from '@tiptap/pm/state';
import type { ContainerID, LoroDoc, LoroTree } from 'loro-crdt/web';
import { LoroSyncPlugin, LoroUndoPlugin, redo, undo } from 'loro-prosemirror';
import { bindingDoc } from './binding.ts';
import { blockIds, type RandomBytes } from './ids.ts';
import { isForeign, sketchBinding, sketchIds, sketchPlaces } from './outline/binding.ts';
import { SketchTree } from './outline/tree.ts';
import { ProseHistory } from './prose/history.ts';
import { sketchSchema } from './schema.ts';
import { UndoSteps } from './undo-steps.ts';
import { createUndoManager, grouped } from './undo.ts';

export type SketchSource =
  /** The Loro map of `sketch:<secId>`. */
  | { readonly doc: LoroDoc; readonly containerId: ContainerID }
  | { readonly doc: LoroDoc; readonly tree: LoroTree };

export interface SketchBinding {
  readonly content: JSONContent;
  readonly undo: Command;
  readonly redo: Command;
  /** Makes a structural command an undo step of its own. */
  readonly step: (command: Command) => Command;
  readonly ids: (random: RandomBytes) => Plugin;
  /** Behind the plugins that change the document. */
  readonly plugins: readonly Plugin[];
  /** Runs a change that undo cannot take back, nor anything before it. */
  readonly load: (change: () => void) => void;
  /** After the editor is destroyed. */
  readonly free: () => void;
}

const EMPTY_SKETCH = { type: 'doc', content: [{ type: 'item', content: [{ type: 'line' }] }] };

export function bindSketch(
  source: SketchSource,
  onBroken: (error: unknown) => void,
): SketchBinding {
  return 'tree' in source ? bindTree(source, onBroken) : bindMap(source);
}

function bindMap({
  doc,
  containerId,
}: {
  readonly doc: LoroDoc;
  readonly containerId: ContainerID;
}): SketchBinding {
  const undoManager = createUndoManager(doc);
  return {
    content: EMPTY_SKETCH,
    undo,
    redo,
    step: (command) => grouped(undoManager, command),
    ids: (random) => blockIds(random),
    plugins: [
      LoroSyncPlugin({ doc: bindingDoc(doc), containerId }),
      LoroUndoPlugin({ doc, undoManager }),
    ],
    load: (change) => {
      // loro-prosemirror commits while the transaction is dispatched, so the load is on the undo
      // stack now; one tap on Undo would empty the sketch.
      change();
      undoManager.clear();
    },
    free: () => undefined,
  };
}

function bindTree(
  { doc, tree }: { readonly doc: LoroDoc; readonly tree: LoroTree },
  onBroken: (error: unknown) => void,
): SketchBinding {
  const sketch = new SketchTree(doc, tree);
  let steps: UndoSteps | undefined;
  const history = new ProseHistory(
    doc,
    onBroken,
    (manager) => (steps = new UndoSteps({ manager, doc, places: sketchPlaces(sketch), isForeign })),
  );
  return {
    content: sketch.read(sketchSchema()).toJSON() as JSONContent,
    undo: history.undo,
    redo: history.redo,
    // The history gives every change but typing a step of its own.
    step: (command) => command,
    ids: (random) => sketchIds(random),
    plugins: [
      history.plugin(),
      sketchBinding({
        sketch,
        beforeWrite: (state) => steps?.remember(state),
        onBroken: (error) => {
          history.break(error);
        },
      }),
    ],
    load: (change) => {
      history.command(change);
      history.manager.clear();
    },
    free: () => {
      history.free();
    },
  };
}
