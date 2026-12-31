// The outliner's keyboard path in real browsers (M00-11, ADR-0004): Playwright presses the keys of
// interaction.md in an editor bound to Loro, and a second device that receives the Loro updates
// shows the same outline.
import { startLoro } from '@scholion/spike-crdt';
import { LoroDoc } from 'loro-crdt/web';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { createSketchEditor, type SketchEditor } from './editor.ts';
import { isBlockId } from './ids.ts';
import { isBlockType } from './schema.ts';
import { places } from './structure.ts';
import { outline } from './testing/sketch.ts';
import { inMap, inTree, type SourceOf, SOURCES } from './testing/sources.ts';
import './outliner.css';

const mounted: SketchEditor[] = [];

beforeAll(async () => {
  await startLoro(() => performance.now());
});

afterEach(() => {
  vi.useRealTimers();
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

/** The other device: a document that imported everything `doc` wrote, in an editor of its own. */
async function otherDevice(doc: LoroDoc): Promise<SketchEditor> {
  const copy = new LoroDoc();
  copy.import(doc.export({ mode: 'update' }));
  return mount(copy);
}

const editorBox = (index = 0) => page.getByRole('textbox', { name: 'Sketch' }).nth(index);
const caretText = (sketch: SketchEditor): string =>
  sketch.editor.state.selection.$from.parent.textContent;
const press = (keys: string) => userEvent.keyboard(keys);

// Arrow keys and Home move the caret natively; ProseMirror learns of it from `selectionchange`,
// which Chromium dispatches a task later. A key pressed sooner than any person could would still
// act on the old block, so the tests wait for the caret before the next structural key.

/** ProseMirror sets the caret again 20 ms after focus, a gap that focus-window.ts leaves open. */
const pastSecondReset = () => new Promise((resolve) => setTimeout(resolve, 50));

/** Device A writes "shared" and an empty block below; device B starts from A's state. */
async function twoDevices(): Promise<{ a: SketchEditor; b: SketchEditor; sync: () => void }> {
  const first = new LoroDoc();
  first.setPeerId(1n);
  const a = await mount(first);
  await userEvent.click(editorBox());
  await press('shared{Enter}');
  const second = new LoroDoc();
  second.setPeerId(2n);
  second.import(first.export({ mode: 'update' }));
  const b = await mount(second);
  const sync = (): void => {
    const fromA = first.export({ mode: 'update', from: second.oplogVersion() });
    const fromB = second.export({ mode: 'update', from: first.oplogVersion() });
    first.import(fromB);
    second.import(fromA);
  };
  return { a, b, sync };
}

/** Both devices write "x" below "shared" and indent it before they hear of each other. */
async function indentOnBoth(a: SketchEditor, b: SketchEditor, sync: () => void): Promise<void> {
  await userEvent.click(editorBox(0));
  await press('{Control>}{End}{/Control}x');
  sync();
  await expect.poll(() => outline(b.editor.state.doc)).toEqual(['shared', 'x']);
  await press('{Tab}');
  await userEvent.click(editorBox(1));
  await press('{Control>}{End}{/Control}');
  await expect.poll(() => caretText(b)).toBe('x');
  await press('{Tab}');
  expect(outline(a.editor.state.doc)).toEqual([{ shared: ['x'] }]);
  sync();
}

describe.each(SOURCES)('a sketch in $name', (storage) => {
  beforeEach(() => {
    sourceOf = storage.sourceOf;
  });

  describe('the keyboard path', () => {
    it('M00-11 Enter, Tab, Shift+Tab, Alt+↑/↓, collapse, zoom and undo work with keys alone', async () => {
      const doc = new LoroDoc();
      const sketch = await mount(doc);
      const shown = () => outline(sketch.editor.state.doc);
      await userEvent.click(editorBox());

      await press('one{Enter}two{Tab}{Enter}three');
      expect(shown()).toEqual([{ one: ['two', 'three'] }]);

      await press('{Shift>}{Tab}{/Shift}');
      expect(shown()).toEqual([{ one: ['two'] }, 'three']);

      await press('{Alt>}{ArrowUp}{/Alt}');
      expect(shown()).toEqual(['three', { one: ['two'] }]);
      await press('{Control>}z{/Control}');
      expect(shown()).toEqual([{ one: ['two'] }, 'three']);
      await press('{Control>}{Shift>}z{/Shift}{/Control}');
      expect(shown()).toEqual(['three', { one: ['two'] }]);
      // With loro-prosemirror redo leaves the caret at the end of "one", not in "three" that it
      // moved (ADR-0004, gaps). Back to "three" by keys.
      await press('{Control>}{Home}{/Control}');
      await expect.poll(() => caretText(sketch)).toBe('three');
      await press('{Alt>}{ArrowDown}{/Alt}');
      expect(shown()).toEqual([{ one: ['two'] }, 'three']);

      // Up from the start of "three" through "two" to the start of "one"; collapse and expand it.
      await press('{ArrowUp}{ArrowUp}');
      await expect.poll(() => caretText(sketch)).toBe('one');
      await press('{Control>}{ArrowUp}{/Control}');
      await expect.element(page.getByText('two', { exact: true })).not.toBeVisible();
      await expect
        .element(page.getByRole('button', { name: 'Expand' }))
        .toHaveAttribute('aria-expanded', 'false');
      await press('{Control>}{ArrowDown}{/Control}');
      await expect.element(page.getByText('two', { exact: true })).toBeVisible();

      await press('{Control>}{Shift>}.{/Shift}{/Control}');
      const path = page.getByRole('navigation', { name: 'Zoom path' });
      await expect.element(path).toBeVisible();
      await expect.element(path.getByRole('button', { name: 'Sketch' })).toBeVisible();
      await expect.element(path.getByText('one')).toHaveAttribute('aria-current', 'location');
      await expect.element(page.getByText('three', { exact: true })).not.toBeVisible();
      await press('{Escape}');
      // Hidden again, so it leaves the accessibility tree that role queries read.
      await expect.element(path).not.toBeInTheDocument();
      await expect.element(page.getByText('three', { exact: true })).toBeVisible();

      // Typing goes on where the caret was, at the start of the block that was zoomed.
      await press('!');
      expect(shown()).toEqual([{ '!one': ['two'] }, 'three']);

      // Enter at the start opens a block above; Tab and Shift+Tab take a block with its children.
      await press('{Home}{Enter}{ArrowUp}zero{ArrowDown}');
      expect(shown()).toEqual(['zero', { '!one': ['two'] }, 'three']);
      await expect.poll(() => caretText(sketch)).toBe('!one');
      await press('{Tab}');
      expect(shown()).toEqual([{ zero: [{ '!one': ['two'] }] }, 'three']);
      await press('{Shift>}{Tab}{/Shift}');
      expect(shown()).toEqual(['zero', { '!one': ['two'] }, 'three']);

      const other = await otherDevice(doc);
      expect(outline(other.editor.state.doc)).toEqual(shown());
    });

    it('M00-11g ↑ to the first block right after focus moves the caret', async () => {
      const sketch = await mount(new LoroDoc());
      await userEvent.click(editorBox());
      await press('one{Enter}two{Home}');
      await expect.poll(() => sketch.editor.state.selection.$from.parentOffset).toBe(0);
      sketch.editor.view.dom.blur();
      // ProseMirror's 200 ms after focus (focus-window.ts) never pass while its clock stands still.
      vi.useFakeTimers({ toFake: ['Date'] });
      sketch.editor.view.focus();
      await pastSecondReset();
      await press('{ArrowUp}');
      await expect.poll(() => caretText(sketch)).toBe('one');
    });

    it('M00-11g a browser’s reset of the caret on focus is undone, also when a key follows at once', async () => {
      const sketch = await mount(new LoroDoc());
      const { view } = sketch.editor;
      await userEvent.click(editorBox());
      await press('one{Enter}two');
      expect(caretText(sketch)).toBe('two');
      view.dom.blur();
      vi.useFakeTimers({ toFake: ['Date'] });
      // What a browser does that resets the selection, then a key before ProseMirror heard of it.
      view.dom.focus();
      document.getSelection()?.collapse(page.getByText('one', { exact: true }).element(), 0);
      view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
      expect(document.getSelection()?.anchorNode?.textContent).toBe('two');
      expect(caretText(sketch)).toBe('two');
    });

    it('M00-11 Ctrl+Home and Tab leave the editor, past every toggle', async () => {
      const doc = new LoroDoc();
      const sketch = await mount(doc);
      const after = document.createElement('button');
      after.textContent = 'After the editor';
      document.body.append(after);
      await userEvent.click(editorBox());
      // Tab indents wherever a block can go deeper; in the first block it cannot (ADR-0004, gaps).
      await press('first{Enter}child{Tab}{Enter}more{Shift>}{Tab}{/Shift}');
      await expect.element(page.getByRole('button', { name: 'Collapse' })).toBeInTheDocument();
      await press('{Control>}{Home}{/Control}');
      await expect.poll(() => caretText(sketch)).toBe('first');
      await press('{Tab}');
      await expect.element(page.getByRole('button', { name: 'After the editor' })).toHaveFocus();
      expect(outline(sketch.editor.state.doc)).toEqual([{ first: ['child'] }, 'more']);
    });

    it('M00-11 Backspace at the start of a block joins it to the one above', async () => {
      const doc = new LoroDoc();
      const sketch = await mount(doc);
      await userEvent.click(editorBox());
      await press('one{Enter}two{Home}{Backspace}');
      expect(outline(sketch.editor.state.doc)).toEqual(['onetwo']);
    });
  });

  describe('two devices', () => {
    it('M00-11 edits on both devices merge, and each editor shows the merged outline', async () => {
      const { a, b, sync } = await twoDevices();
      // A types into the empty block and indents it; B adds a block of its own below.
      await userEvent.click(editorBox(0));
      await press('{Control>}{End}{/Control}from a{Tab}');
      await userEvent.click(editorBox(1));
      await press('{Control>}{End}{/Control}{Enter}from b');
      sync();

      await expect.poll(() => outline(a.editor.state.doc)).toEqual(outline(b.editor.state.doc));
      expect(outline(a.editor.state.doc)).toEqual([{ shared: ['from a'] }, 'from b']);
    });
  });

  describe('what assistive technology learns', () => {
    it('M00-11 blocks are list items with level, position, set size and a type prefix', async () => {
      const doc = new LoroDoc();
      const sketch = await mount(doc);
      await userEvent.click(editorBox());
      await press('question{Enter}answer{Tab}{Enter}reason{Shift>}{Tab}{/Shift}');
      // A type is set the way M01's commands will set it: an attribute of the block.
      const { view } = sketch.editor;
      view.dispatch(view.state.tr.setNodeAttribute(0, 'type', 'question'));

      const top = page.getByRole('listitem', { level: 1 });
      await expect.element(top.first()).toHaveAttribute('aria-posinset', '1');
      await expect.element(top.first()).toHaveAttribute('aria-setsize', '2');
      // The visible "?" is drawn by CSS with empty alternative text on the marker, a button that
      // zooms (M00-11c) and that Tab passes by like the toggle; the prefix comes before the text.
      // Each block's list says it is one, for WebKit.
      const first = top.first().element();
      const prefix = first.querySelector('.sketch-prefix');
      if (prefix === null) throw new Error('no type prefix');
      expect(getComputedStyle(prefix, '::before').content).toBe('"Question: "');
      const glyph = first.querySelector('[role="button"][aria-label="Zoom in"]');
      expect(glyph?.getAttribute('data-glyph')).toBe('?');
      expect(glyph?.textContent).toBe('');
      expect(glyph?.getAttribute('tabindex')).toBe('-1');
      expect(first.parentElement?.getAttribute('role')).toBe('list');
      const nested = page.getByRole('listitem', { level: 2 });
      expect(nested.element().textContent).toContain('answer');
      await expect.element(nested).toHaveAttribute('aria-setsize', '1');
      await expect.element(top.nth(1)).toHaveAttribute('aria-posinset', '2');

      // For pointers and browse mode; keys have Mod+↑/↓, so Tab passes it by.
      const toggle = page.getByRole('button', { name: 'Collapse' });
      await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect.element(toggle).toHaveAttribute('tabindex', '-1');
      await userEvent.click(toggle);
      await expect
        .element(page.getByRole('button', { name: 'Expand' }))
        .toHaveAttribute('aria-expanded', 'false');
      await expect.element(page.getByRole('listitem', { level: 2 })).not.toBeInTheDocument();
    });

    it('M00-11 the editor is a labelled multi-line text box in the content language', async () => {
      await mount(new LoroDoc());
      const box = editorBox();
      await expect.element(box).toHaveAttribute('aria-multiline', 'true');
      await expect.element(box).toHaveAttribute('lang', 'en');
      await expect.element(box).toHaveAttribute('spellcheck', 'true');
    });
  });

  describe('pasted HTML', () => {
    it('M00-11 sets no block attribute from a web page, only the editor’s own, checked', async () => {
      const sketch = await mount(new LoroDoc());
      await userEvent.click(editorBox());
      sketch.editor.view.pasteHTML(
        '<ul><li type="disc" value="7" data-block-type="claim">kept</li>' +
          '<li data-block-type="nonsense" data-block-id="blk-!">foreign</li></ul>',
      );
      const blocks = places(sketch.editor.state.doc).map(({ node }) => node.attrs);
      expect(outline(sketch.editor.state.doc)).toEqual(['kept', 'foreign']);
      expect(blocks.map(({ type }) => type as unknown)).toEqual(['claim', 'thought']);
      expect(blocks.every(({ id, type }) => isBlockId(id) && isBlockType(type))).toBe(true);
    });
  });
});

describe('two devices at work on one block', () => {
  beforeEach(() => {
    sourceOf = inMap;
  });

  it('M00-11 records a gap: a block both devices indent at once is there twice', async () => {
    const { a, b, sync } = await twoDevices();
    await indentOnBoth(a, b, sync);
    await expect.poll(() => outline(a.editor.state.doc)).toEqual(outline(b.editor.state.doc));
    // Each device wrote its indent as a deletion and a new block (ADR-0004, gaps); the ID plugin
    // then gave the second copy an ID of its own. Should this ever show "x" once, the gap closed.
    expect(outline(a.editor.state.doc)).toEqual([{ shared: ['x', 'x'] }]);
    const ids = places(a.editor.state.doc).map(({ node }) => String(node.attrs['id']));
    expect(new Set(ids).size).toBe(3);
  });

  it('M00-11 records a gap: what one device types into a block the other indents is lost', async () => {
    const { a, b, sync } = await twoDevices();
    // Both work on the same empty block: A types and indents it, B types into it.
    await userEvent.click(editorBox(0));
    await press('{Control>}{End}{/Control}from a{Tab}');
    await userEvent.click(editorBox(1));
    await press('{Control>}{End}{/Control}from b');
    sync();

    await expect.poll(() => outline(a.editor.state.doc)).toEqual(outline(b.editor.state.doc));
    // loro-prosemirror writes the indent as a deletion and a new block, so B's words went into
    // a block that no longer exists (ADR-0004, gaps). Should this ever keep them, the gap closed.
    expect(outline(a.editor.state.doc)).toEqual([{ shared: ['from a'] }]);
  });

  it('M00-11l a block both devices indent at once is there once', async () => {
    sourceOf = inTree;
    const { a, b, sync } = await twoDevices();
    await indentOnBoth(a, b, sync);
    expect(outline(a.editor.state.doc)).toEqual(outline(b.editor.state.doc));
    expect(outline(a.editor.state.doc)).toEqual([{ shared: ['x'] }]);
  });

  it('M00-11l what one device types into a block the other indents is kept', async () => {
    sourceOf = inTree;
    const { a, b, sync } = await twoDevices();
    await userEvent.click(editorBox(0));
    await press('{Control>}{End}{/Control}from a{Tab}');
    await userEvent.click(editorBox(1));
    await press('{Control>}{End}{/Control}from b');
    sync();
    const shown = outline(a.editor.state.doc);
    expect(shown).toEqual(outline(b.editor.state.doc));
    expect([[{ shared: ['from afrom b'] }], [{ shared: ['from bfrom a'] }]]).toContainEqual(shown);
  });
});
