// Input methods in the outliner (M00-11b, ADR-0004), in Chromium (testing/ime.ts): composing in a
// block, and the buttons that a phone has for structural commands, pressed while it goes on – on
// Android the word just typed is a composition until a space follows.
import type { EditorView } from '@tiptap/pm/view';
import { startLoro } from '@scholion/spike-crdt';
import type { JSONContent } from '@tiptap/core';
import { LoroDoc } from 'loro-crdt/web';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { createSketchEditor, type SketchEditor } from './editor.ts';
import {
  CAN_COMPOSE,
  commit,
  compose,
  CompositionCount,
  japanese,
  korean,
  pressWhileComposing,
  touch,
} from './testing/ime.ts';
import { idOf, outline, sketch as sketchOf } from './testing/sketch.ts';
import { inMap, inTree, type SourceOf, SOURCES } from './testing/sources.ts';
import { findBlock } from './zoom.ts';
import './outliner.css';

const mounted: SketchEditor[] = [];
let count: CompositionCount;

beforeAll(async () => {
  await startLoro(() => performance.now());
});
beforeEach(() => {
  count = new CompositionCount();
});
afterEach(() => {
  count.stop();
  for (const sketch of mounted.splice(0)) sketch.destroy();
  document.body.replaceChildren();
});

/** How the sketches of a test are stored. */
let sourceOf: SourceOf = inMap;

async function mount(doc: LoroDoc): Promise<SketchEditor> {
  const element = document.createElement('div');
  document.body.append(element);
  const sketch = createSketchEditor({
    element,
    source: sourceOf(doc),
    random: (bytes) => crypto.getRandomValues(bytes),
    lang: 'en',
  });
  mounted.push(sketch);
  await sketch.ready;
  return sketch;
}

/** "one", "two" with "three" below it, and "four". */
async function example(): Promise<{ doc: LoroDoc; sketch: SketchEditor }> {
  const doc = new LoroDoc();
  const sketch = await mount(doc);
  sketch.load(
    sketchOf(
      { text: 'one' },
      { text: 'two', children: [{ text: 'three' }] },
      { text: 'four' },
    ).toJSON() as JSONContent,
  );
  return { doc, sketch };
}

/** The caret in the block `text`, past the one ProseMirror sets 20 ms after focus. */
async function caretIn(sketch: SketchEditor, text: string, offset = text.length): Promise<void> {
  const found = findBlock(sketch.editor.state.doc, idOf(text));
  if (found === null) throw new Error(`no block "${text}"`);
  sketch.editor.commands.focus(found.pos + 2 + offset);
  await new Promise((resolve) => setTimeout(resolve, 50));
}

/** The editor and one on another device show `expected`. */
async function expectEverywhere(
  { doc, sketch }: Awaited<ReturnType<typeof example>>,
  expected: readonly unknown[],
): Promise<void> {
  expect(outline(sketch.editor.state.doc)).toEqual(expected);
  const copy = new LoroDoc();
  copy.import(doc.export({ mode: 'update' }));
  expect(outline((await mount(copy)).editor.state.doc)).toEqual(expected);
}

/** A finger on `target`: a mouse would hide the bar (accessory-bar.ts). */
function tap(target: Element): void {
  const init = { bubbles: true, cancelable: true, pointerType: 'touch' };
  target.dispatchEvent(new PointerEvent('pointerdown', init));
  target.dispatchEvent(new PointerEvent('pointerup', init));
  target.dispatchEvent(new PointerEvent('click', init));
}

/** A finger that swipes a block away from the text's start, to outdent it (touch.ts). */
function swipeOutdent(view: EditorView, line: Element): void {
  const { left, top } = line.getBoundingClientRect();
  const at = (x: number) => ({ clientX: left + 100 + x, clientY: top + 8 });
  touch(view, line);
  const pointer = (type: string, x: number): void => {
    const init = { bubbles: true, cancelable: true, isPrimary: true, pointerId: 7, ...at(x) };
    line.dispatchEvent(new PointerEvent(type, { ...init, pointerType: 'touch' }));
  };
  pointer('pointerdown', 0);
  for (const x of [-10, -30, -60]) pointer('pointermove', x);
  pointer('pointerup', -60);
}

/** The button, the block with "wor" being composed at its end, and the sketch after "words". */
const PRESSED: readonly (readonly [string, string, readonly unknown[]])[] = [
  ['Outdent', 'three', ['one', 'two', 'threewords', 'four']],
  ['Move up', 'four', ['one', 'fourwords', { two: ['three'] }]],
  ['Undo', 'three', ['one', { two: ['threeds'] }, 'four']],
];

describe.each(SOURCES)('a sketch in $name', (storage) => {
  beforeEach(() => {
    sourceOf = storage.sourceOf;
  });

  describe.runIf(CAN_COMPOSE)('composing in the outliner', () => {
    it('M00-11b at the start, inside and at the end of a block', async () => {
      const opened = await example();
      await caretIn(opened.sketch, 'one', 0);
      await japanese();
      await caretIn(opened.sketch, 'two', 1);
      await japanese();
      await caretIn(opened.sketch, 'three');
      await korean();
      await expectEverywhere(opened, ['日本one', { t日本wo: ['three한글'] }, 'four']);
      expect(count).toMatchObject({ started: 4, ended: 4 });
    });

    it('M00-11b in the empty block of a new sketch', async () => {
      const doc = new LoroDoc();
      const sketch = await mount(doc);
      sketch.editor.commands.focus('start');
      await new Promise((resolve) => setTimeout(resolve, 50));
      await japanese();
      await expectEverywhere({ doc, sketch }, ['日本']);
      expect(count).toMatchObject({ started: 1, ended: 1 });
    });

    it('M00-11b at the start of a sketch whose first block has a type and children', async () => {
      const doc = new LoroDoc();
      const sketch = await mount(doc);
      sketch.load(
        sketchOf({
          text: 'one',
          type: 'question',
          children: [{ text: 'two' }],
        }).toJSON() as JSONContent,
      );
      await caretIn(sketch, 'one', 0);
      await japanese();
      await expectEverywhere({ doc, sketch }, [{ 日本one: ['two'] }]);
      expect(count).toMatchObject({ started: 1, ended: 1 });
    });

    it('M00-11b in a block just made, block after block', async () => {
      const opened = await example();
      await caretIn(opened.sketch, 'three');
      await userEvent.keyboard('{Enter}');
      await japanese();
      await userEvent.keyboard('{Enter}');
      await korean();
      await expectEverywhere(opened, ['one', { two: ['three', '日本', '한글'] }, 'four']);
    });

    it('M00-11b keys the input method uses make, move and leave no block', async () => {
      const opened = await example();
      await caretIn(opened.sketch, 'three');
      await compose('に', 'にほ');
      for (const key of ['Enter', 'Tab', 'Backspace', 'ArrowUp', 'Escape']) {
        expect(pressWhileComposing(opened.sketch.editor.view.dom, key), key).toBe(false);
      }
      // ProseMirror alone would act on them again after a touch.
      touch(opened.sketch.editor.view);
      for (const key of ['Enter', 'Backspace']) {
        expect(pressWhileComposing(opened.sketch.editor.view.dom, key), key).toBe(false);
      }
      await commit('日本');
      await expectEverywhere(opened, ['one', { two: ['three日本'] }, 'four']);
    });
  });

  describe.runIf(CAN_COMPOSE)('another device types while the author composes in a block', () => {
    /** Composes in "three" while "XY" arrives, typed at the start of the block `text`. */
    async function composeWhileTyped(text: string): Promise<Awaited<ReturnType<typeof example>>> {
      const opened = await example();
      const theirs = new LoroDoc();
      theirs.import(opened.doc.export({ mode: 'update' }));
      const { view } = (await mount(theirs)).editor;
      const found = findBlock(view.state.doc, idOf(text));
      view.dispatch(view.state.tr.insertText('XY', (found?.pos ?? 0) + 2));
      await caretIn(opened.sketch, 'three');
      await compose('に', 'にほ');
      opened.doc.import(theirs.export({ mode: 'update' }));
      await compose('にほん', '日本');
      await commit('日本');
      return opened;
    }

    it('M00-11b in another block: both texts stand', async () => {
      const opened = await composeWhileTyped('four');
      await expectEverywhere(opened, ['one', { two: ['three日本'] }, 'XYfour']);
      expect(count.brokenOff).toBe(0);
    });

    it('M00-11b in the same block: a gap of loro-prosemirror, which breaks the composition off', async () => {
      const opened = await composeWhileTyped('three');
      if (sourceOf === inTree) {
        await expectEverywhere(opened, ['one', { two: ['XYthree日本'] }, 'four']);
        expect(count).toMatchObject({ started: 1, ended: 1, brokenOff: 0 });
        return;
      }
      expect(count.brokenOff).toBe(1);
      const shown = opened.sketch.editor.state.doc.textContent;
      expect(shown).toContain('にほ');
      expect(shown).toContain('日本');
    });
  });

  describe.runIf(CAN_COMPOSE)('a button pressed while a word is composed', () => {
    it.each(PRESSED)('M00-11b %s ends the composition first', async (name, block, expected) => {
      const opened = await example();
      await caretIn(opened.sketch, block);
      tap(opened.sketch.editor.view.dom);
      await compose('w', 'wo', 'wor');
      tap(page.getByRole('button', { name, exact: true }).element());
      expect(count).toMatchObject({ started: 1, ended: 1 });
      expect(opened.sketch.editor.view.hasFocus()).toBe(true);
      // After an undo loro-prosemirror puts the caret at the end and only some milliseconds later where
      // it belongs; a letter in between goes to the wrong block (ADR-0004).
      await new Promise((resolve) => setTimeout(resolve, 100));
      // The input method was told, and starts afresh with the next letter.
      await compose('d', 'ds');
      await commit('ds');
      await expectEverywhere(opened, expected);
      expect(count).toMatchObject({ started: 2, ended: 2 });
    });

    it('M00-11b a swipe ends the composition first', async () => {
      const opened = await example();
      await caretIn(opened.sketch, 'three');
      await compose('w', 'wo', 'wor');
      const { view } = opened.sketch.editor;
      const line = view.domAtPos(view.state.selection.from).node.parentElement;
      if (line === null) throw new Error('no line around the caret');
      swipeOutdent(view, line);
      expect(count).toMatchObject({ started: 1, ended: 1 });
      await compose('d', 'ds');
      await commit('ds');
      await expectEverywhere(opened, ['one', 'two', 'threewords', 'four']);
    });

    it.each(['Collapse', 'Zoom in'])('M00-11b %s lets the composition go on', async (name) => {
      const opened = await example();
      await caretIn(opened.sketch, 'two');
      await compose('w', 'wo', 'wor');
      const found = findBlock(opened.sketch.editor.state.doc, idOf('two'));
      const block = opened.sketch.editor.view.nodeDOM(found?.pos ?? -1) as HTMLElement;
      tap(page.elementLocator(block).getByRole('button', { name }).first().element());
      await compose('word', 'words');
      await commit('words');
      await expectEverywhere(opened, ['one', { twowords: ['three'] }, 'four']);
      expect(count).toMatchObject({ started: 1, ended: 1 });
    });
  });

  describe('closing the editor', () => {
    it('M00-11b with the bar shown leaves nothing behind that asks for the caret', async () => {
      const { sketch } = await example();
      await caretIn(sketch, 'three');
      tap(sketch.editor.view.dom);
      let asked = 0;
      const { view } = sketch.editor;
      const coordsAtPos = view.coordsAtPos.bind(view);
      view.coordsAtPos = (...args) => {
        asked += 1;
        return coordsAtPos(...args);
      };
      view.dispatch(view.state.tr.insertText('!'));
      sketch.destroy();
      mounted.splice(0);
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
      expect(asked).toBe(0);
    });
  });
});

describe('right after an undo', () => {
  /** "!" typed behind "three" and undone with the bar's button; the block the caret is in. */
  async function typeAndUndo(): Promise<() => string> {
    const { sketch } = await example();
    await caretIn(sketch, 'three');
    const { view } = sketch.editor;
    const blockOfCaret = (): string => view.state.selection.$from.parent.textContent;
    view.dispatch(view.state.tr.insertText('!'));
    tap(view.dom);
    tap(page.getByRole('button', { name: 'Undo', exact: true }).element());
    expect(outline(view.state.doc)).toEqual(['one', { two: ['three'] }, 'four']);
    return blockOfCaret;
  }

  it('M00-11b records a gap: the caret stands at the end first, where a quick key would type', async () => {
    sourceOf = inMap;
    const blockOfCaret = await typeAndUndo();
    // Should this ever fail: loro-prosemirror puts the caret back at once.
    expect(blockOfCaret()).toBe('four');
    await expect.poll(blockOfCaret).toBe('three');
  });

  it('M00-11l the caret is back where it was at once', async () => {
    sourceOf = inTree;
    const blockOfCaret = await typeAndUndo();
    expect(blockOfCaret()).toBe('three');
  });
});
