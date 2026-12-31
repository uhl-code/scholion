// The sketch editor on a Loro tree (M00-11l) where a real page matters beside the keys and input
// methods, which keyboard.browser.test.ts and ime.browser.test.ts press for both ways of storing.
import { startLoro } from '@scholion/spike-crdt';
import type { JSONContent } from '@tiptap/core';
import { LoroDoc, LoroText } from 'loro-crdt/web';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { moveDown, moveUp } from '../commands.ts';
import { createSketchEditor, type SketchEditor } from '../editor.ts';
import { sync } from '../testing/bound-device.ts';
import { idOf, outline, sketch as sketchOf } from '../testing/sketch.ts';
import { findBlock } from '../zoom.ts';
import '../outliner.css';

const SECTION = 'sketch:sec-0000000a';
const mounted: SketchEditor[] = [];

beforeAll(async () => {
  await startLoro(() => performance.now());
});
afterEach(() => {
  for (const sketch of mounted.splice(0)) sketch.destroy();
  document.body.replaceChildren();
});

interface Opened {
  readonly doc: LoroDoc;
  readonly sketch: SketchEditor;
  readonly errors: unknown[];
}

function open(doc: LoroDoc): Opened {
  const element = document.createElement('div');
  document.body.append(element);
  const errors: unknown[] = [];
  const sketch = createSketchEditor({
    element,
    source: { doc, tree: doc.getTree(SECTION) },
    random: (bytes) => crypto.getRandomValues(bytes),
    onBroken: (error) => errors.push(error),
  });
  mounted.push(sketch);
  return { doc, sketch, errors };
}

/** Two devices with "one", "two" and "three", the second opened on what the first has stored. */
function devices(): [Opened, Opened] {
  const a = open(new LoroDoc());
  a.sketch.load(
    sketchOf({ text: 'one' }, { text: 'two' }, { text: 'three' }).toJSON() as JSONContent,
  );
  const doc = new LoroDoc();
  doc.import(a.doc.export({ mode: 'snapshot' }));
  return [a, open(doc)];
}

const shown = ({ sketch }: Opened): unknown[] => outline(sketch.editor.state.doc);
function putCaret({ sketch }: Opened, text: string, offset: number): void {
  const found = findBlock(sketch.editor.state.doc, idOf(text));
  sketch.editor.commands.setTextSelection((found?.pos ?? 0) + 2 + offset);
}
const type = ({ sketch }: Opened, text: string): void => {
  sketch.editor.view.dispatch(sketch.editor.state.tr.insertText(text));
};
/** The text of the caret's block with a bar where the caret is. */
function caret({ sketch }: Opened): string {
  const { $from } = sketch.editor.state.selection;
  const text = $from.parent.textContent;
  return `${text.slice(0, $from.parentOffset)}|${text.slice($from.parentOffset)}`;
}

describe('the sketch editor on a Loro tree', () => {
  it('M00-11l undo and redo put the caret back into the block and to the letter, whatever arrived since', () => {
    const [a, b] = devices();
    putCaret(a, 'three', 2);
    const { view } = a.sketch.editor;
    moveUp(view.state, view.dispatch, view);
    putCaret(a, 'one', 1);
    putCaret(b, 'three', 0);
    type(b, '😀 ');
    sync(a, b);
    expect(shown(a)).toEqual(['one', '😀 three', 'two']);
    expect(a.sketch.undo()).toBe(true);
    expect(shown(a)).toEqual(['one', 'two', '😀 three']);
    expect(caret(a)).toBe('😀 th|ree');
    expect(a.sketch.redo()).toBe(true);
    expect(shown(a)).toEqual(['one', '😀 three', 'two']);
    // Where the author pressed undo.
    expect(caret(a)).toBe('o|ne');
    sync(a, b);
    expect(shown(b)).toEqual(shown(a));
    expect([a.errors, b.errors]).toEqual([[], []]);
  });

  it('M00-11l the caret finds its block, too, when a faulty peer gave two the same ID', () => {
    const [a] = devices();
    putCaret(a, 'two', 3);
    type(a, '!');
    putCaret(a, 'one', 0);
    const [first, second] = a.doc.getTree(SECTION).roots();
    second?.data.set('id', first?.data.get('id') ?? '');
    a.doc.commit();
    expect(shown(a)).toEqual(['one', 'two!', 'three']);
    a.sketch.undo();
    expect(caret(a)).toBe('two|');
  });

  it('M00-11l typing is undone a word at a time, and a block moved right after it by itself', () => {
    const [a] = devices();
    putCaret(a, 'one', 3);
    for (const letter of ' brave new') type(a, letter);
    const { view } = a.sketch.editor;
    moveDown(view.state, view.dispatch, view);
    const lines = [];
    for (let step = 0; step < 4; step += 1) {
      a.sketch.undo();
      lines.push(shown(a)[0]);
    }
    expect(lines).toEqual(['one brave new', 'one brave ', 'one ', 'one']);
  });

  it('M00-11l a sketch that cannot be stored any more takes no more letters and says so', () => {
    const [a, b] = devices();
    // Somebody writes past the editor and does not commit.
    const text = a.doc.getTree(SECTION).roots()[0]?.data.get('text');
    if (!(text instanceof LoroText)) throw new Error('no text');
    text.insert(0, 'Stray ');
    putCaret(a, 'one', 3);
    type(a, '!');
    expect(a.errors).toHaveLength(1);
    expect(a.sketch.editor.isEditable).toBe(false);
    expect(a.sketch.undo()).toBe(false);
    // Gestures and buttons do not ask whether the editor can be edited.
    const { view } = a.sketch.editor;
    const before = shown(a);
    moveDown(view.state, view.dispatch, view);
    type(a, '?');
    expect(shown(a)).toEqual(before);
    // Another device's change no longer reaches this editor, and does not break it either.
    putCaret(b, 'two', 3);
    type(b, '!');
    sync(a, b);
    expect(a.errors).toHaveLength(1);
    expect(shown(a)).toEqual(['one!', 'two', 'three']);
  });
});
