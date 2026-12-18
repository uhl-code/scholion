// One sketch editor (editor.md, "Editor instances"): a Tiptap editor bound with loro-prosemirror to
// the Loro map of a sketch, with the outliner's keys, its touch gestures and keyboard accessory bar,
// block IDs, zoom and what screen readers need.
// Tiptap's core extensions stay (editable state, focus events, clipboard text); its injected
// stylesheet does not, because the lab's policy allows no inline styles (outliner.css has the
// rules).
//
// loro-prosemirror imports the bare `loro-crdt`, whose browser entry blocks the main thread while
// it loads (spikes/crdt/src/loro.ts); the lab and the browser tests resolve it to `loro-crdt/web`,
// so that the binding and the document share one Loro, started once with startLoro.
import { Editor, Extension, type JSONContent } from '@tiptap/core';
import { keymap } from '@tiptap/pm/keymap';
import type { ContainerID, LoroDoc } from 'loro-crdt/web';
import { LoroSyncPlugin, LoroUndoPlugin, redo, undo } from 'loro-prosemirror';
import {
  createListClipboardPlugin,
  createSafariInputMethodWorkaroundPlugin,
} from 'prosemirror-flat-list';
import { createAccessoryBar } from './accessory-bar.ts';
import { collapsePlugin } from './collapse.ts';
import { indent, moveDown, moveUp, outdent, sketchKeys } from './commands.ts';
import { blockIds, type RandomBytes } from './ids.ts';
import { ENGLISH_LABELS, ItemView, type SketchLabels } from './item-view.ts';
import { sketchNodes } from './schema.ts';
import { structurePlugin } from './structure.ts';
import { swipePlugin } from './touch.ts';
import { createUndoManager, grouped, groupedKeys } from './undo.ts';
import { setZoom, zoomPath, zoomPlugin } from './zoom.ts';

export interface SketchEditorOptions {
  /** Where the breadcrumb and the editor go; emptied first. */
  readonly element: HTMLElement;
  readonly doc: LoroDoc;
  /** The Loro map of `sketch:<secId>`. */
  readonly containerId: ContainerID;
  readonly random: RandomBytes;
  readonly labels?: SketchLabels;
  /** Content language of the project, for spelling and speech. */
  readonly lang?: string;
}

export interface SketchEditor {
  readonly editor: Editor;
  /** Resolves once loro-prosemirror has read the Loro map into the editor. */
  readonly ready: Promise<void>;
  zoomTo(id: string | null): void;
  /** Opens `content` as where the sketch starts: no edit, so nothing undo could take back. */
  load(content: JSONContent): void;
  destroy(): void;
}

const EMPTY_SKETCH = { type: 'doc', content: [{ type: 'item', content: [{ type: 'line' }] }] };

type BindingDoc = Parameters<typeof LoroSyncPlugin>[0]['doc'];

/**
 * loro-prosemirror types its document as one with the root maps `doc` and `data`, which it uses
 * only without a container ID; with one, as here, any document is bound.
 */
const bindingDoc = (doc: LoroDoc): BindingDoc => doc as BindingDoc;

function breadcrumb(
  nav: HTMLElement,
  path: readonly { id: string; text: string }[],
  labels: SketchLabels,
  zoomTo: (id: string | null, focus: boolean) => void,
): void {
  const document = nav.ownerDocument;
  nav.hidden = path.length === 0;
  const list = document.createElement('ol');
  const entry = (text: string, id: string | null, current: boolean): void => {
    const li = document.createElement('li');
    if (current) {
      // The zoomed block heads the editor; the breadcrumb names it for screen readers only.
      li.textContent = text;
      li.ariaCurrent = 'location';
      li.className = 'visually-hidden';
    } else {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text;
      let finger = false;
      button.addEventListener('pointerdown', (event) => {
        finger = event.pointerType === 'touch' || event.pointerType === 'pen';
      });
      button.addEventListener('click', (event) => {
        // Keys and a mouse go back to the text; a finger does not open the on-screen keyboard. A
        // click without a pointer (detail 0) came from a key or assistive technology.
        zoomTo(id, event.detail === 0 || !finger);
        finger = false;
      });
      li.append(button);
    }
    list.append(li);
  };
  entry(labels.sketch, null, false);
  path.forEach(({ id, text }, index) => {
    entry(text === '' ? '…' : text, id, index === path.length - 1);
  });
  nav.replaceChildren(list);
}

export function createSketchEditor(options: SketchEditorOptions): SketchEditor {
  const labels = options.labels ?? ENGLISH_LABELS;
  const document = options.element.ownerDocument;
  const nav = document.createElement('nav');
  nav.className = 'sketch-breadcrumb';
  nav.ariaLabel = labels.breadcrumb;
  nav.hidden = true;
  const mount = document.createElement('div');
  options.element.replaceChildren(nav, mount);
  const undoManager = createUndoManager(options.doc);
  // Gestures and the accessory bar run the keys' commands, each an undo step of its own as a key's.
  const touchCommands = {
    indent: grouped(undoManager, indent),
    outdent: grouped(undoManager, outdent),
    moveUp: grouped(undoManager, moveUp),
    moveDown: grouped(undoManager, moveDown),
    undo,
    redo,
  };

  const Outliner = Extension.create({
    name: 'sketchOutliner',
    // Before Tiptap's own keymap (priority 100), which would split and join blocks its own way.
    priority: 1000,
    addProseMirrorPlugins() {
      return [
        keymap(groupedKeys(undoManager, sketchKeys)),
        swipePlugin(touchCommands),
        blockIds(options.random),
        structurePlugin(),
        zoomPlugin(),
        collapsePlugin(),
        createListClipboardPlugin(this.editor.schema),
        createSafariInputMethodWorkaroundPlugin(),
        LoroSyncPlugin({ doc: bindingDoc(options.doc), containerId: options.containerId }),
        LoroUndoPlugin({ doc: options.doc, undoManager }),
      ];
    },
  });

  const [doc, Item, ...rest] = sketchNodes;
  if (doc === undefined || Item === undefined) throw new Error('sketch schema without its nodes');
  const ItemWithView = Item.extend({
    addNodeView:
      () =>
      ({ node, view, getPos, decorations }) =>
        new ItemView(node, view, getPos, decorations, labels),
  });

  const editor: Editor = new Editor({
    element: mount,
    extensions: [doc, ItemWithView, ...rest, Outliner],
    // As JSON: Tiptap parses string content, the empty default included, with DOMParser, which
    // enforced Trusted Types block (ADR-0004, gaps). Pasted and dropped HTML still meet that sink.
    content: EMPTY_SKETCH,
    injectCSS: false,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': labels.sketch,
        spellcheck: 'true',
        class: 'sketch-editor',
        ...(options.lang === undefined ? {} : { lang: options.lang }),
      },
    },
  });

  const accessoryBar = createAccessoryBar(editor, touchCommands, labels);
  options.element.append(accessoryBar.element);

  const zoomTo = (id: string | null, focus = true): void => {
    setZoom(id)(editor.state, editor.view.dispatch);
    if (focus) editor.view.focus();
  };
  let shown = '[]';
  const onTransaction = (): void => {
    const path = zoomPath(editor.state);
    const key = JSON.stringify(path);
    if (key === shown) return;
    shown = key;
    breadcrumb(nav, path, labels, zoomTo);
  };
  editor.on('transaction', onTransaction);

  // loro-prosemirror reads the Loro map in a task of its own after the view exists.
  const ready = new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

  return {
    editor,
    ready,
    zoomTo,
    load: (content) => {
      // loro-prosemirror commits while the transaction is dispatched, so the load is on the undo
      // stack now; one tap on Undo would empty the sketch.
      editor.commands.setContent(content);
      undoManager.clear();
    },
    destroy: () => {
      editor.off('transaction', onTransaction);
      accessoryBar.destroy();
      editor.destroy();
      options.element.replaceChildren();
    },
  };
}
