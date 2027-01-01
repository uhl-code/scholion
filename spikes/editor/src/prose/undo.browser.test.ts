// Undo in the prose editor (M00-11f, ADR-0003): typing and structural commands as undo steps, text
// that two devices delete and both bring back, the selection undo restores, and Loro's panic. Every
// document here is edited through the editor, with real keys where a key does it.
import { startLoro } from '@scholion/spike-crdt';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { EditorView } from '@tiptap/pm/view';
import { LoroDoc, LoroList, LoroMap, UndoManager } from 'loro-crdt/web';
import { LoroSyncPlugin, loroSyncPluginKey, LoroUndoPlugin } from 'loro-prosemirror';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { bindingDoc } from '../binding.ts';
import { blockIds } from '../ids.ts';
import type { ProseEditor } from './editor.ts';
import { PAUSE_MS } from './history.ts';
import { proseSchema } from './schema.ts';
import {
  caretAfter,
  closeEditors,
  copyOf,
  mount,
  SECTION,
  section,
  shown,
  sync,
  undo,
  wait,
} from './testing.ts';
import './prose.css';

beforeAll(async () => {
  await startLoro(() => performance.now());
});

afterEach(() => {
  vi.restoreAllMocks();
  closeEditors();
});

async function redo({ editor }: ProseEditor): Promise<void> {
  editor.view.focus();
  await userEvent.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
  await wait(1);
}

function select({ editor }: ProseEditor, text: string): void {
  const start = editor.state.doc.textContent.indexOf(text) + 1;
  editor.view.focus();
  editor.view.dispatch(
    editor.state.tr.setSelection(
      TextSelection.create(editor.state.doc, start, start + text.length),
    ),
  );
}

const selected = ({ editor }: ProseEditor): string => {
  const { from, to } = editor.state.selection;
  return editor.state.doc.textBetween(from, to);
};

/** Dispatches typing `time` ms after the last change: a clock the test sets, not the machine. */
function typeAt({ editor }: ProseEditor, text: string, time: number): void {
  editor.view.dispatch(editor.state.tr.insertText(text).setTime(time));
}

/** The IDs of the section's paragraphs, as Loro has them. */
function storedIds(doc: LoroDoc): unknown[] {
  const children = doc.getMap(SECTION).get('children');
  if (!(children instanceof LoroList)) throw new Error('no children');
  return (children.toArray() as unknown[]).map((child) => {
    const attributes: unknown = child instanceof LoroMap ? child.get('attributes') : undefined;
    return attributes instanceof LoroMap ? (attributes.get('id') as unknown) : undefined;
  });
}

const shownIds = ({ editor }: ProseEditor): unknown[] =>
  editor.state.doc.content.content.map((paragraph): unknown => paragraph.attrs['id']);

/** The binding without the spike's history: with the undo plugin for `manager`, or with none. */
async function plainEditor(doc: LoroDoc, manager?: UndoManager): Promise<EditorView> {
  const containerId = doc.getMap(SECTION).id;
  const view = new EditorView(document.body, {
    state: EditorState.create({
      schema: proseSchema(),
      plugins: [
        LoroSyncPlugin({ doc: bindingDoc(doc), containerId }),
        ...(manager ? [LoroUndoPlugin({ doc, undoManager: manager })] : []),
        blockIds((bytes) => crypto.getRandomValues(bytes), { paragraph: 'par' }),
      ],
    }),
  });
  await wait(1);
  return view;
}

function closePlain(view: EditorView): void {
  loroSyncPluginKey.getState(view.state)?.docSubscription?.();
  view.destroy();
}

const paragraphs = (view: EditorView): string[] =>
  view.state.doc.content.content.map((paragraph) => paragraph.textContent);

describe('undo steps', () => {
  it('M00-11f undo takes back a word at a time, however long someone types without a pause', async () => {
    const prose = await mount(section('Text.'));
    caretAfter(prose, 'Text.');
    let time = 0;
    // 300 ms apart: Loro's merge interval, counted from the first change, would cut inside words.
    for (const character of ' slow words') typeAt(prose, character, (time += 300));
    expect(shown(prose)).toBe('Text. slow words');
    await undo(prose);
    expect(shown(prose)).toBe('Text. slow ');
    await undo(prose);
    expect(shown(prose)).toBe('Text. ');
    await undo(prose);
    expect(shown(prose)).toBe('Text.');
    await redo(prose);
    await redo(prose);
    expect(shown(prose)).toBe('Text. slow ');
  });

  it('M00-11f a pause, another place and Enter each end a typing step', async () => {
    const prose = await mount(section('Text.'));
    caretAfter(prose, 'Text.');
    typeAt(prose, 'a', 0);
    typeAt(prose, 'b', PAUSE_MS - 1);
    typeAt(prose, 'c', 2 * PAUSE_MS - 1);
    await undo(prose);
    expect(shown(prose)).toBe('Text.ab');
    await undo(prose);
    expect(shown(prose)).toBe('Text.');
    caretAfter(prose, 'Text');
    await userEvent.keyboard('x');
    caretAfter(prose, 'T');
    await userEvent.keyboard('y');
    await undo(prose);
    expect(shown(prose)).toBe('Textx.');
    caretAfter(prose, 'Textx');
    await userEvent.keyboard('o{Enter}n');
    expect(shown(prose)).toBe('Textxo|n.');
    for (const expected of ['Textxo|.', 'Textxo.', 'Textx.', 'Text.']) {
      await undo(prose);
      expect(shown(prose)).toBe(expected);
    }
  });

  it('M00-11f another device’s change ends a typing step, and undo leaves that change alone', async () => {
    const doc = section('One.', 'Two.');
    const other = copyOf(doc, 2n);
    const [prose, remote] = [await mount(doc), await mount(other)];
    /** The other device types in front of the first or the second paragraph. */
    const elsewhere = async (position: number): Promise<void> => {
      remote.editor.view.dispatch(remote.editor.state.tr.insertText('!', position));
      sync(doc, other);
      await wait(1);
    };
    caretAfter(prose, 'One');
    await userEvent.keyboard('ab');
    await elsewhere(8);
    await userEvent.keyboard('cd');
    // In the run being typed in, where Loro ends the group itself.
    await elsewhere(1);
    caretAfter(prose, 'abcd');
    await userEvent.keyboard('ef');
    expect(shown(prose)).toBe('!Oneabcdef.|T!wo.');
    for (const expected of ['!Oneabcd.|T!wo.', '!Oneab.|T!wo.', '!One.|T!wo.']) {
      await undo(prose);
      expect(shown(prose)).toBe(expected);
    }
  });

  it('M00-11f typing and structural commands are undone one by one, the latest first', async () => {
    const doc = section('Text.');
    const tree = doc.getTree('outline');
    const [a, b] = [tree.createNode(), tree.createNode()];
    doc.commit();
    const prose = await mount(doc);
    const { history, editor } = prose;
    if (history === undefined) throw new Error('the editor is not bound');
    const outline = (): string => (b.parent()?.id === a.id ? 'b in a' : 'side by side');
    caretAfter(prose, 'Text');
    // All of it within the merge interval.
    await userEvent.keyboard('one');
    history.command(() => {
      b.move(a);
      doc.commit({ origin: 'cmd:outline.indent' });
    });
    await userEvent.keyboard('two');
    editor.commands.insertContent({ type: 'citation', attrs: { refs: [], mode: 'normal' } });
    await userEvent.keyboard('three');
    const seen = [`${shown(prose)} ${outline()}`];
    for (let step = 0; step < 5; step++) {
      await undo(prose);
      seen.push(`${shown(prose)} ${outline()}`);
    }
    expect(seen).toEqual([
      'Textonetwo[citation]three. b in a',
      'Textonetwo[citation]. b in a',
      'Textonetwo. b in a',
      'Textone. b in a',
      'Textone. side by side',
      'Text. side by side',
    ]);
  });

  it('M00-11f records a gap: the undo plugin of loro-prosemirror takes the callbacks of the manager, which name commands and carry anchors, and leaves none when its editor closes', async () => {
    const doc = section('Text.');
    const onPush = vi.fn(() => ({ value: 'command', cursors: [] }));
    const manager = new UndoManager(doc, { mergeInterval: 0, onPush });
    const view = await plainEditor(doc, manager);
    view.dispatch(view.state.tr.insertText('x', 1));
    expect(manager.canUndo()).toBe(true);
    expect(onPush).not.toHaveBeenCalled();
    closePlain(view);
    doc.getMap('meta').set('title', 'New');
    doc.commit({ origin: 'cmd:meta.setTitle' });
    expect(onPush).not.toHaveBeenCalled();
    manager.free();
  });
});

describe('undo without the undo plugin of loro-prosemirror', () => {
  it('M00-11f reaches the screen, and redo stays', async () => {
    const doc = section('Text.');
    const manager = new UndoManager(doc, { mergeInterval: 0 });
    const view = await plainEditor(doc);
    view.dispatch(view.state.tr.insertText('b', 1));
    view.dispatch(view.state.tr.insertText('a', 1));
    manager.undo();
    expect(paragraphs(view)).toEqual(['bText.']);
    manager.redo();
    expect(paragraphs(view)).toEqual(['abText.']);
    manager.undo();
    manager.undo();
    expect(paragraphs(view)).toEqual(['Text.']);
    expect(manager.canUndo()).toBe(false);
    closePlain(view);
    manager.free();
  });

  it('M00-11f records a gap: the repair of an ID that an undo brings back twice becomes an undo step, which empties redo and which undo never gets past', async () => {
    const doc = section('One.', 'Two.', 'Three.');
    const other = copyOf(doc, 2n);
    const [here, there] = [doc, other].map((one) => new UndoManager(one, { mergeInterval: 0 }));
    if (here === undefined || there === undefined) throw new Error('no managers');
    const [view, remote] = [await plainEditor(doc), await plainEditor(other)];
    view.dispatch(view.state.tr.insertText('First ', 1));
    for (const one of [view, remote]) {
      const start = one.state.doc.child(0).nodeSize;
      one.dispatch(one.state.tr.delete(start, start + one.state.doc.child(1).nodeSize));
    }
    sync(doc, other);
    await wait(1);
    there.undo();
    sync(doc, other);
    await wait(1);
    for (let step = 0; step < 4; step++) {
      here.undo();
      // Never "One." again: each undo takes back the repair, and the plugin repairs once more.
      expect(paragraphs(view)).toEqual(['First One.', 'Two.', 'Two.', 'Three.']);
      expect(here.canRedo()).toBe(false);
    }
    closePlain(view);
    closePlain(remote);
    here.free();
    there.free();
  });
});

describe('text both devices delete and both bring back', () => {
  it('M00-11f stands twice, the same on both devices; redo on one of them takes its copy away', async () => {
    const a = section('Keep this word here.');
    const b = copyOf(a, 2n);
    const [first, second] = [await mount(a), await mount(b)];
    for (const prose of [first, second]) {
      select(prose, 'this ');
      await userEvent.keyboard('{Delete}');
    }
    sync(a, b);
    await wait(1);
    expect(shown(first)).toBe('Keep word here.');
    await undo(first);
    await undo(second);
    sync(a, b);
    await wait(1);
    expect(shown(first)).toBe('Keep this this word here.');
    expect(shown(second)).toBe(shown(first));
    await redo(second);
    sync(a, b);
    await wait(1);
    expect(shown(first)).toBe('Keep this word here.');
    expect(shown(second)).toBe(shown(first));
  });

  it('M00-11f a paragraph stands twice with an ID each, but records a gap: after an undo the new ID reaches the screen, not the document', async () => {
    const a = section('One.', 'Two.', 'Three.');
    const b = copyOf(a, 2n);
    const [first, second] = [await mount(a), await mount(b)];
    for (const { editor } of [first, second]) editor.view.dispatch(editor.state.tr.delete(6, 12));
    sync(a, b);
    await wait(1);
    await undo(first);
    sync(a, b);
    await wait(1);
    expect(shown(second)).toBe('One.|Two.|Three.');
    await undo(second);
    expect(shown(second)).toBe('One.|Two.|Two.|Three.');
    // The binding writes nothing while it undoes, so Loro keeps the ID twice. Should both sets have
    // four IDs one day, the gap closed.
    expect(new Set(shownIds(second)).size).toBe(4);
    expect(new Set(storedIds(b)).size).toBe(3);
    // The next device to receive it repairs it for both, as an undo step nobody asked for.
    expect(first.history?.manager.canUndo()).toBe(false);
    sync(a, b);
    await wait(1);
    expect(first.history?.manager.canUndo()).toBe(true);
    sync(a, b);
    await wait(1);
    expect(new Set(storedIds(a)).size).toBe(4);
    expect(storedIds(b)).toEqual(storedIds(a));
    expect(shownIds(first)).toEqual(storedIds(a));
    expect(shownIds(second)).toEqual(storedIds(a));
  });

  it('M00-11f the next key in the section writes the new ID, as part of that typing step', async () => {
    const a = section('One.', 'Two.', 'Three.');
    const b = copyOf(a, 2n);
    const [first, second] = [await mount(a), await mount(b)];
    for (const { editor } of [first, second]) editor.view.dispatch(editor.state.tr.delete(6, 12));
    sync(a, b);
    await undo(first);
    sync(a, b);
    await wait(1);
    await undo(second);
    expect(new Set(storedIds(b)).size).toBe(3);
    caretAfter(second, 'Three');
    await userEvent.keyboard('x');
    expect(storedIds(b)).toEqual(shownIds(second));
    expect(new Set(storedIds(b)).size).toBe(4);
    await undo(second);
    expect(new Set(storedIds(b)).size).toBe(3);
  });
});

describe('the selection undo restores', () => {
  /** Deletes `today`, lets another device type `typed` in front, and undoes the deletion. */
  async function restored(typed: string): Promise<string> {
    const doc = section('Hello today it rains.');
    const other = copyOf(doc, 2n);
    const [prose, remote] = [await mount(doc), await mount(other)];
    select(prose, 'today');
    await userEvent.keyboard('{Delete}');
    remote.editor.view.dispatch(remote.editor.state.tr.insertText(typed, 1));
    sync(doc, other);
    await wait(1);
    await undo(prose);
    expect(shown(prose)).toBe(`${typed}Hello today it rains.`);
    return selected(prose);
  }

  it('M00-11f selects the text brought back, also after another device typed in front of it', async () => {
    expect(await restored('')).toBe('today');
    expect(await restored('XY')).toBe('today');
  });

  it('M00-11f records a gap: it is one place off for each character outside the BMP the other device typed in front', async () => {
    // What is typed next replaces the wrong letters. Should these be "today", Loro counts right.
    expect(await restored('😀')).toBe('oday ');
    expect(await restored('😀😀')).toBe('day i');
  });
});

describe('Loro’s panic in undo', () => {
  /** The case of M00-10d, by two editors; `stored` gets every update, as storage would. */
  async function panicking(stored: Uint8Array[]): Promise<{ prose: ProseEditor; broken: Error[] }> {
    const a = section('ab');
    const b = copyOf(a, 2n);
    stored.push(a.export({ mode: 'snapshot' }));
    a.subscribeLocalUpdates((update) => stored.push(update));
    b.subscribeLocalUpdates((update) => stored.push(update));
    const broken: Error[] = [];
    const prose = await mount(a, { onBroken: (error) => broken.push(error as Error) });
    const other = await mount(b);
    const type = ({ editor }: ProseEditor, text: string, from: number, to: number): void => {
      editor.view.dispatch(editor.state.tr.insertText(text, from, to));
    };
    caretAfter(prose, 'a');
    await userEvent.keyboard('{Backspace}');
    type(other, 'c😀', 1, 1);
    a.import(b.export({ mode: 'update', from: a.oplogVersion() }));
    type(other, '', 2, 4);
    // Without this letter Loro panics no more since 1.21.2 (text-undo.test.ts).
    type(prose, 'a', 1, 1);
    await undo(prose);
    expect(shown(prose)).toBe('c😀b');
    sync(a, b);
    type(prose, 'de', 1, 1);
    type(other, 'f', 1, other.editor.state.doc.content.size - 1);
    sync(a, b);
    await wait(1);
    return { prose, broken };
  }

  it('M00-11f typing meets it; the editor reports it and closes, and the document opened again from storage takes typing and undo', async () => {
    const stored: Uint8Array[] = [];
    const { prose, broken } = await panicking(stored);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (let step = 0; step < 4 && broken.length === 0; step++) await undo(prose);
    expect(broken.map(String)).toEqual([expect.stringMatching(/RuntimeError: unreachable/i)]);
    expect(errors.mock.calls.flat().join('\n')).toMatch(/string_slice\.rs/);

    // The broken editor takes no more input: each letter throws and is neither shown nor stored.
    const thrown: string[] = [];
    const listener = (event: ErrorEvent): void => {
      thrown.push(event.message);
      event.preventDefault();
    };
    window.addEventListener('error', listener);
    const updates = stored.length;
    prose.editor.view.focus();
    await userEvent.keyboard('no');
    await wait(1);
    window.removeEventListener('error', listener);
    expect(thrown).toEqual([
      expect.stringMatching(/recursive use/),
      expect.stringMatching(/recursive use/),
    ]);
    expect(shown(prose)).toBe('f');
    expect(prose.editor.view.dom.textContent).toBe('f');
    expect(stored.length).toBe(updates);
    expect(() => {
      prose.destroy();
    }).not.toThrow();

    // A new document in the same WebAssembly instance will do; only the broken one is lost to it.
    const doc = new LoroDoc();
    doc.setPeerId(5n);
    doc.importBatch(stored);
    const again = await mount(doc);
    expect(shown(again)).toBe('f');
    caretAfter(again, 'f');
    await userEvent.keyboard('g');
    expect(shown(again)).toBe('fg');
    await undo(again);
    expect(shown(again)).toBe('f');
  });
});
