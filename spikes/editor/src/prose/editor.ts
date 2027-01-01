// One prose editor (editor.md, "Editor instances"): a Tiptap editor on the prose schema, bound to
// the Loro map of a section with loro-prosemirror, or – for the measurement of M00-11a – without a
// binding, to tell what the binding costs. Undo is Loro's, in steps by word and pause
// (history.ts, M00-11f).
//
// Like the sketch editor it takes content as JSON only and injects no stylesheet (editor.ts).
import { Editor, Extension, type Extensions, type JSONContent } from '@tiptap/core';
import { keymap } from '@tiptap/pm/keymap';
import type { EditorState, Plugin } from '@tiptap/pm/state';
import type { ContainerID, LoroDoc, LoroText } from 'loro-crdt/web';
import { LoroSyncPlugin, loroSyncPluginKey, LoroUndoPlugin } from 'loro-prosemirror';
import { bindingDoc } from '../binding.ts';
import { CompositionGate } from '../composition.ts';
import { keysEndFocusWindow } from '../focus-window.ts';
import { blockIds, type RandomBytes } from '../ids.ts';
import { isForeign, sectionBinding, sectionPlaces } from '../section/binding.ts';
import { blockExtensions, blockKeys, blockPlugins, blockSchema } from '../section/blocks.ts';
import { paragraphIds } from '../section/ids.ts';
import { sectionExtensions, sectionSchema } from '../section/schema.ts';
import { configureText, readSection } from '../section/text.ts';
import { UndoSteps } from '../undo-steps.ts';
import type { ProseAnchors } from './anchors.ts';
import { ProseHistory } from './history.ts';
import { keepLaidOut } from './laid-out.ts';
import { proseExtensions } from './schema.ts';

interface TextSource {
  readonly doc: LoroDoc;
  readonly text: LoroText;
  readonly blocks?: boolean;
}

/** What the editor shows: a section stored in Loro, or JSON that no binding writes anywhere. */
export type ProseSource =
  | { readonly doc: LoroDoc; readonly containerId: ContainerID }
  // One Loro text for the whole section and a binding of our own (section/, M00-11k).
  // With `blocks`, lists, quotes, theorems, figures and tables beside paragraphs (M00-11m).
  | TextSource
  | { readonly content: JSONContent };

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
   * Loro panicked in an undo, or our own binding could not write or draw a change: this editor is
   * unusable, and only what storage already has is to be trusted. Whoever opened the editor opens
   * the document again from there.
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
  readonly extensions: Extensions;
  readonly content: JSONContent;
  readonly history: ProseHistory | undefined;
  readonly plugins: Plugin[];
  readonly repairs: (random: RandomBytes) => Plugin[];
  /** Before the editor is destroyed: loro-prosemirror leaves its subscription to Loro behind. */
  readonly unsubscribe: (state: EditorState) => void;
  /** After it: an undo manager records every commit until it is freed. */
  readonly free: () => void;
}

const UNBOUND: Omit<Binding, 'content'> = {
  extensions: proseExtensions,
  repairs: (random) => [blockIds(random, { paragraph: 'par' })],
  history: undefined,
  plugins: [],
  unsubscribe: () => undefined,
  free: () => undefined,
};

function bind({ source, anchors, onBroken }: ProseEditorOptions): Binding {
  if ('content' in source) return { ...UNBOUND, content: source.content };
  if ('text' in source) return bindText(source, onBroken);
  const { doc, containerId } = source;
  const history = new ProseHistory(doc, onBroken);
  return {
    ...UNBOUND,
    content: EMPTY,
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

function bindText(
  { doc, text, blocks = false }: TextSource,
  onBroken?: (error: unknown) => void,
): Binding {
  configureText(doc);
  let undo: UndoSteps | undefined;
  const history = new ProseHistory(
    doc,
    onBroken,
    (manager) => (undo = new UndoSteps({ manager, doc, places: sectionPlaces(text), isForeign })),
  );
  return {
    ...UNBOUND,
    extensions: blocks ? blockExtensions : sectionExtensions,
    content: readSection(
      blocks ? blockSchema() : sectionSchema(),
      text.toDelta(),
    ).doc.toJSON() as JSONContent,
    history,
    plugins: [
      keymap({ 'Mod-z': history.undo, 'Mod-Shift-z': history.redo }),
      history.plugin(),
      ...(blocks ? [blockKeys()] : []),
      sectionBinding({
        doc,
        text,
        beforeWrite: (state) => undo?.remember(state),
        onBroken: (error) => {
          history.break(error);
        },
      }),
    ],
    repairs: blocks ? blockPlugins : (random) => [paragraphIds(random)],
    free: () => {
      history.free();
    },
  };
}

export function createProseEditor(options: ProseEditorOptions): ProseEditor {
  const binding = bind({
    ...options,
    onBroken: (error) => {
      // Loro takes nothing more, and no letter may stand on screen that nobody stores.
      // loro-prosemirror throws before the editor shows one.
      if ('text' in options.source) editor.setEditable(false);
      options.onBroken?.(error);
    },
  });
  const gate = new CompositionGate();
  const Prose = Extension.create({
    name: 'prose',
    // Before Tiptap's own keymap (priority 100).
    priority: 1000,
    addProseMirrorPlugins: () => [
      keysEndFocusWindow(),
      ...gate.plugins(),
      ...binding.plugins,
      ...binding.repairs(options.random),
      keepLaidOut(),
    ],
  });
  const mount = options.element.ownerDocument.createElement('div');
  options.element.replaceChildren(mount);
  const editor = new Editor({
    element: mount,
    extensions: [...binding.extensions, Prose],
    content: binding.content,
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
