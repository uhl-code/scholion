// The editor a task is done in, and a second device that has the same document. Loro must have
// started (startup.ts) before this module's functions run.
import { insertNode, insertTextRun, rootNode } from '@scholion/spike-crdt';
import { createSketchEditor } from '@scholion/spike-editor';
import { configureText, createProseEditor } from '@scholion/spike-editor/prose';
import { LoroDoc, LoroList, LoroMap, LoroText } from 'loro-crdt/web';
import {
  FOOTNOTE,
  proseParts,
  readProse,
  readProsePage,
  readSketch,
  readSketchPage,
  sketchContent,
} from './reading.ts';
import { sectionAsText } from '../prose/section.ts';
import type { InputTask } from './tasks.ts';

export interface Stage {
  /** The text box. */
  readonly element: HTMLElement;
  /** What the editor, and what the page holds. */
  readonly reading: () => string;
  readonly onPage: () => string;
  /** What another device shows once it has everything this one wrote. */
  readonly elsewhere: () => Promise<string>;
  /** Calls `listener` after every change; the editor is not ready for another one then. */
  readonly onChange: (listener: () => void) => void;
  /** Another device's text arrives, now or when nobody composes; `arrived` runs when it has. */
  readonly receive: (text: string, waits: boolean, arrived: () => void) => void;
  readonly undo: () => boolean;
  readonly destroy: () => void;
}

const PROSE = 'prose:sec-0000000a';
const SKETCH = 'sketch:sec-0000000a';
const random = (bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> =>
  crypto.getRandomValues(bytes);

function copyOf(doc: LoroDoc, ownBinding = false): LoroDoc {
  const copy = new LoroDoc();
  if (ownBinding) configureText(copy);
  copy.import(doc.export({ mode: 'update' }));
  return copy;
}

/** The text as another device wrote it, so that there is nothing here to undo. */
function writeProse(start: string): LoroDoc {
  const doc = new LoroDoc();
  const root = rootNode(doc, PROSE);
  proseParts(start).forEach((parts, index) => {
    const number = String(index + 1);
    const paragraph = insertNode(root.children, index, 'paragraph', { id: `par-0000000${number}` });
    parts.forEach((part, at) => {
      if (part === FOOTNOTE) {
        const note = insertNode(paragraph.children, at, 'footnote', { id: `fnt-0000000${number}` });
        insertTextRun(note.children, 0).insert(0, 'BGH, NJW 2019, 1234.');
      } else {
        insertTextRun(paragraph.children, at).insert(0, part);
      }
    });
  });
  doc.commit();
  return doc;
}

/** The first run of text in the first paragraph. */
function firstRun(doc: LoroDoc): LoroText {
  let node: unknown = doc.getMap(PROSE);
  for (let depth = 0; depth < 2; depth++) {
    const children: unknown = node instanceof LoroMap ? node.get('children') : undefined;
    node = children instanceof LoroList ? children.get(0) : undefined;
  }
  if (!(node instanceof LoroText)) throw new Error('the section does not start with text');
  return node;
}

async function openProse(host: HTMLElement, start: string, ownBinding: boolean): Promise<Stage> {
  const theirs = ownBinding ? sectionAsText(writeProse(start), PROSE).doc : writeProse(start);
  const doc = copyOf(theirs, ownBinding);
  const open = (element: HTMLElement, source: LoroDoc): ReturnType<typeof createProseEditor> =>
    createProseEditor({
      element,
      source: ownBinding
        ? { doc: source, text: source.getText(PROSE) }
        : { doc: source, containerId: source.getMap(PROSE).id },
      random,
      label: 'Text',
      lang: 'de',
    });
  const prose = open(host, doc);
  await prose.ready;
  const { editor } = prose;
  return {
    element: editor.view.dom,
    reading: () => readProse(editor.getJSON()),
    onPage: () => readProsePage(editor.view.dom),
    elsewhere: async () => {
      const other = open(document.createElement('div'), copyOf(doc, ownBinding));
      await other.ready;
      const reading = readProse(other.editor.getJSON());
      other.destroy();
      return reading;
    },
    onChange: (listener) => {
      editor.on('transaction', listener);
    },
    receive: (text, waits, arrived) => {
      // In the one text of a section, a paragraph starts with a character of its own.
      if (ownBinding) theirs.getText(PROSE).insert(1, text);
      else firstRun(theirs).insert(0, text);
      theirs.commit();
      const arrive = (): void => {
        doc.import(theirs.export({ mode: 'update', from: doc.oplogVersion() }));
        arrived();
      };
      if (waits) prose.whenComposed(arrive);
      else arrive();
    },
    undo: () => prose.history?.undo(editor.state, editor.view.dispatch) ?? false,
    destroy: () => {
      prose.destroy();
    },
  };
}

async function openSketch(host: HTMLElement, start: string): Promise<Stage> {
  const doc = new LoroDoc();
  const open = (element: HTMLElement, source: LoroDoc): ReturnType<typeof createSketchEditor> =>
    createSketchEditor({
      element,
      source: { doc: source, containerId: source.getMap(SKETCH).id },
      random,
      lang: 'de',
    });
  const sketch = open(host, doc);
  await sketch.ready;
  sketch.load(sketchContent(start));
  const { editor } = sketch;
  return {
    element: editor.view.dom,
    reading: () => readSketch(editor.getJSON()),
    onPage: () => readSketchPage(editor.view.dom),
    elsewhere: async () => {
      const other = open(document.createElement('div'), copyOf(doc));
      await other.ready;
      const reading = readSketch(other.editor.getJSON());
      other.destroy();
      return reading;
    },
    onChange: (listener) => {
      editor.on('transaction', listener);
    },
    receive: () => {
      throw new Error('no task has another device type in the sketch');
    },
    undo: () => sketch.undo(),
    destroy: () => {
      sketch.destroy();
    },
  };
}

export const openStage = (
  host: HTMLElement,
  { surface, start, ownBinding = false }: InputTask,
): Promise<Stage> =>
  surface === 'prose' ? openProse(host, start, ownBinding) : openSketch(host, start);
