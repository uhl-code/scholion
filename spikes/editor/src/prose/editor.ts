// One prose editor (editor.md, "Editor instances"): a Tiptap editor on the prose schema, bound to
// the Loro map of a section with loro-prosemirror, or – for the measurement of M00-11a – without a
// binding, to tell what the binding costs. Undo is Loro's, in steps by word and pause
// (history.ts, M00-11f).
//
// Like the sketch editor it takes content as JSON only and injects no stylesheet (editor.ts).
import { Editor, Extension, type JSONContent } from '@tiptap/core';
import { keymap } from '@tiptap/pm/keymap';
import type { EditorState, Plugin } from '@tiptap/pm/state';
import type { ContainerID, LoroDoc } from 'loro-crdt/web';
import { LoroSyncPlugin, loroSyncPluginKey, LoroUndoPlugin } from 'loro-prosemirror';
import { bindingDoc } from '../binding.ts';
import { CompositionGate } from '../composition.ts';
import { keysEndFocusWindow } from '../focus-window.ts';
import { blockIds, type RandomBytes } from '../ids.ts';
import type { ProseAnchors } from './anchors.ts';
import { ProseHistory } from './history.ts';
import { keepLaidOut } from './laid-out.ts';
import { proseExtensions } from './schema.ts';

/** What the editor shows: a section stored in Loro, or JSON that no binding writes anywhere. */
export type ProseSource =
  { readonly doc: LoroDoc; readonly containerId: ContainerID } | { readonly content: JSONContent };

export interface ProseEditorOptions {
  /** Where the editor goes; emptied first. */
  readonly element: HTMLElement;
  readonly source: ProseSource;
  readonly random: RandomBytes;
  /** The name of the text box. */
  readonly label: string;
  /** Content language of the project, for spelling and speech. */
  readonly lang: string;
  /** Sentence anchors to carry through what is typed here (anchors.ts). */
  readonly anchors?: ProseAnchors;
  /**
   * Loro panicked in an undo: this editor and its document are unusable, and only what storage
   * already has is to be trusted. Whoever opened the editor opens the document again from there.
   */
  readonly onBroken?: (error: unknown) => void;
}

export interface ProseEditor {
  readonly editor: Editor;
  /** The undo steps; none without a binding. */
  readonly history: ProseHistory | undefined;
  /** Runs a change from elsewhere, such as an import into the Loro document, once nobody composes. */
  readonly whenComposed: (change: () => void) => void;
  /** Resolves once loro-prosemirror has read the Loro map into the editor. */
  readonly ready: Promise<void>;
  destroy(): void;
}

/**
 * A class for an element around editors, under which the browser skips the layout and painting of
 * paragraphs off screen (prose.css) – most of what a keystroke costs in a long section (ADR-0003).
 */
export const SKIP_OFF_SCREEN = 'prose-skip-off-screen';

const EMPTY: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

interface Binding {
  readonly history: ProseHistory | undefined;
  readonly plugins: Plugin[];
  /** Before the editor is destroyed: loro-prosemirror leaves its subscription to Loro behind. */
  readonly unsubscribe: (state: EditorState) => void;
  /** After it: an undo manager records every commit until it is freed. */
  readonly free: () => void;
}

const UNBOUND: Binding = {
  history: undefined,
  plugins: [],
  unsubscribe: () => undefined,
  free: () => undefined,
};

function bind({ source, anchors, onBroken }: ProseEditorOptions): Binding {
  if ('content' in source) return UNBOUND;
  const { doc, containerId } = source;
  const history = new ProseHistory(doc, onBroken);
  return {
    history,
    plugins: [
      keymap({ 'Mod-z': history.undo, 'Mod-Shift-z': history.redo }),
      history.plugin(),
      LoroSyncPlugin({ doc: bindingDoc(doc), containerId }),
      LoroUndoPlugin({ doc, undoManager: history.manager }),
      ...(anchors ? [anchors.plugin()] : []),
    ],
    unsubscribe: (state) => loroSyncPluginKey.getState(state)?.docSubscription?.(),
    free: () => {
      history.free();
    },
  };
}

export function createProseEditor(options: ProseEditorOptions): ProseEditor {
  const binding = bind(options);
  const gate = new CompositionGate();
  const Prose = Extension.create({
    name: 'prose',
    // Before Tiptap's own keymap (priority 100).
    priority: 1000,
    addProseMirrorPlugins: () => [
      keysEndFocusWindow(),
      ...gate.plugins(),
      ...binding.plugins,
      blockIds(options.random, 'paragraph', 'par'),
      keepLaidOut(),
    ],
  });
  const mount = options.element.ownerDocument.createElement('div');
  options.element.replaceChildren(mount);
  const editor = new Editor({
    element: mount,
    extensions: [...proseExtensions, Prose],
    content: 'content' in options.source ? options.source.content : EMPTY,
    injectCSS: false,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': options.label,
        spellcheck: 'true',
        class: 'prose-editor',
        lang: options.lang,
      },
    },
  });
  // loro-prosemirror reads the Loro map in a task of its own after the view exists.
  const ready = new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
  return {
    editor,
    history: binding.history,
    whenComposed: (change) => {
      gate.run(change);
    },
    ready,
    destroy: () => {
      binding.unsubscribe(editor.state);
      editor.destroy();
      binding.free();
      options.element.replaceChildren();
    },
  };
}
