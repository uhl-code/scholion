// The prose editor in real browsers (M00-11a, ADR-0004): a paragraph with a citation, a footnote and
// a formula, stored in Loro as loro-prosemirror stores it, typed into with real keys.
import { insertNode, insertTextRun, rootNode, startLoro } from '@scholion/spike-crdt';
import { TextSelection } from '@tiptap/pm/state';
import { LoroDoc } from 'loro-crdt/web';
import { loroSyncPluginKey } from 'loro-prosemirror';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { isIdOf } from '../ids.ts';
import { createProseEditor, type ProseEditor, SKIP_OFF_SCREEN } from './editor.ts';
import './prose.css';

const SECTION = 'prose:sec-0000000a';
const mounted: ProseEditor[] = [];

beforeAll(async () => {
  await startLoro(() => performance.now());
});

afterEach(() => {
  for (const prose of mounted.splice(0)) prose.destroy();
  document.body.replaceChildren();
});

/** "Before (vgl. src-00000001 Rn. 4)[1] middle x^2 after." and a second paragraph. */
function section(peer: bigint): LoroDoc {
  const doc = new LoroDoc();
  doc.setPeerId(peer);
  const root = rootNode(doc, SECTION);
  const first = insertNode(root.children, 0, 'paragraph', { id: 'par-00000001' });
  insertTextRun(first.children, 0).insert(0, 'Before ');
  insertNode(first.children, 1, 'citation', {
    refs: [{ sourceId: 'src-00000001', locator: 'Rn. 4', prefix: 'vgl.' }],
    mode: 'normal',
  });
  const note = insertNode(first.children, 2, 'footnote', { id: 'fnt-00000001' });
  insertTextRun(note.children, 0).insert(0, 'The text of the note.');
  insertTextRun(first.children, 3).insert(0, ' middle ');
  insertNode(first.children, 4, 'mathInline', { tex: 'x^2' });
  insertTextRun(first.children, 5).insert(0, ' after.');
  const second = insertNode(root.children, 1, 'paragraph', { id: 'par-00000002' });
  insertTextRun(second.children, 0).insert(0, 'Second.');
  doc.commit();
  return doc;
}

async function mount(doc: LoroDoc): Promise<ProseEditor> {
  const element = document.createElement('div');
  document.body.append(element);
  const prose = createProseEditor({
    element,
    source: { doc, containerId: doc.getMap(SECTION).id },
    random: (bytes) => crypto.getRandomValues(bytes),
    label: 'Text',
    lang: 'en',
  });
  mounted.push(prose);
  await prose.ready;
  return prose;
}

const copyOf = (doc: LoroDoc, peer: bigint): LoroDoc => {
  const copy = new LoroDoc();
  copy.setPeerId(peer);
  copy.import(doc.export({ mode: 'update' }));
  return copy;
};

/** The document as one line: atoms as `[name]`, paragraphs parted by `|`. */
function shown({ editor }: ProseEditor): string {
  const paragraphs: string[] = [];
  editor.state.doc.forEach((paragraph) => {
    let line = '';
    paragraph.forEach((child) => {
      line += child.isText ? (child.text ?? '') : `[${child.type.name}]`;
    });
    paragraphs.push(line);
  });
  return paragraphs.join('|');
}

/** Puts the caret behind the first occurrence of `text`, which one run of text holds. */
function caretAfter({ editor }: ProseEditor, text: string): void {
  let caret = -1;
  editor.state.doc.descendants((node, pos) => {
    const index = node.text?.indexOf(text) ?? -1;
    if (caret < 0 && index >= 0) caret = pos + index + text.length;
    return node.type.name !== 'footnote';
  });
  if (caret < 0) throw new Error(`no "${text}"`);
  editor.view.focus();
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, caret)));
}

/** The run of text in front of the caret, up to the atom or paragraph start before it. */
function beforeCaret({ editor }: ProseEditor): string {
  const { nodeBefore } = editor.state.selection.$from;
  return nodeBefore?.text ?? '';
}

describe('the prose editor', () => {
  it('M00-11a opens what Loro holds, with its atoms, and writes nothing by opening', async () => {
    const doc = section(1n);
    const before = doc.version().toJSON();
    const prose = await mount(doc);
    expect(shown(prose)).toBe('Before [citation][footnote] middle [mathInline] after.|Second.');
    expect(doc.version().toJSON()).toEqual(before);
    const box = page.getByRole('textbox', { name: 'Text' });
    await expect.element(box).toHaveAttribute('aria-multiline', 'true');
    await expect.element(box).toHaveAttribute('lang', 'en');
    await expect.element(page.getByText('(vgl. src-00000001 Rn. 4)')).toBeVisible();
    // A footnote shows its number; its text stays in the document.
    expect(box.element().textContent).not.toContain('The text of the note.');
    expect(prose.editor.state.doc.textContent).toContain('The text of the note.');
  });

  it('M00-11a typing before, between and behind atoms reaches Loro and the other device', async () => {
    const doc = section(1n);
    const prose = await mount(doc);
    for (const [text, typed] of [
      ['Before', ' a'],
      [' middle', ' b'],
      [' after', ' c'],
      ['Second', ' d'],
    ] as const) {
      caretAfter(prose, text);
      await userEvent.keyboard(typed);
    }
    const expected = 'Before a [citation][footnote] middle b [mathInline] after c.|Second d.';
    expect(shown(prose)).toBe(expected);
    const other = await mount(copyOf(doc, 2n));
    expect(shown(other)).toBe(expected);
    expect(other.editor.state.doc.textContent).toContain('The text of the note.');
  });

  it('M00-11a Enter makes a paragraph with an ID of its own, and undo takes it back', async () => {
    const doc = section(1n);
    const prose = await mount(doc);
    caretAfter(prose, ' mid');
    await userEvent.keyboard('{Enter}');
    expect(shown(prose)).toBe('Before [citation][footnote] mid|dle [mathInline] after.|Second.');
    const ids: unknown[] = [];
    prose.editor.state.doc.forEach((paragraph) => ids.push(paragraph.attrs['id']));
    expect(new Set(ids).size).toBe(3);
    expect(ids.every((id) => isIdOf('par', id))).toBe(true);
    expect(ids[0]).toBe('par-00000001');
    await userEvent.keyboard('{Control>}z{/Control}');
    expect(shown(prose)).toBe('Before [citation][footnote] middle [mathInline] after.|Second.');
  });

  it('M00-11a records a gap: the arrow key selects a footnote, and the next character replaces it', async () => {
    const prose = await mount(section(1n));
    caretAfter(prose, 'Before ');
    // Over the citation – selected, then passed – and onto the footnote.
    await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
    expect(prose.editor.state.selection.toJSON()).toMatchObject({ type: 'node' });
    await userEvent.keyboard('x');
    // The footnote is gone with its text. M02 must not let a character replace an atom (ADR-0004).
    expect(shown(prose)).toBe('Before [citation]x middle [mathInline] after.|Second.');
    await userEvent.keyboard('{Control>}z{/Control}');
    expect(shown(prose)).toBe('Before [citation][footnote] middle [mathInline] after.|Second.');
    expect(prose.editor.state.doc.textContent).toContain('The text of the note.');
  });
});

describe('closing and undo', () => {
  it('M00-11a a closed editor no longer listens to Loro', async () => {
    const doc = section(1n);
    const prose = await mount(doc);
    const state = loroSyncPluginKey.getState(prose.editor.state);
    if (state?.docSubscription == null) throw new Error('the editor is not bound');
    const unsubscribe = vi.fn(state.docSubscription);
    state.docSubscription = unsubscribe;
    prose.destroy();
    expect(unsubscribe).toHaveBeenCalledOnce();
    // The document lives on for the next editor.
    mounted.splice(0);
    expect(shown(await mount(doc))).toMatch(/^Before /);
  });

  it('M00-11a records a gap: undo, too, moves the caret behind a citation before it', async () => {
    const prose = await mount(section(1n));
    caretAfter(prose, ' mid');
    await userEvent.keyboard('x');
    expect(beforeCaret(prose)).toBe(' midx');
    await userEvent.keyboard('{Control>}z{/Control}');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(shown(prose)).toBe('Before [citation][footnote] middle [mathInline] after.|Second.');
    // On a single device: undo restores the selection as a change from elsewhere does (below).
    expect(beforeCaret(prose)).toBe('Before ');
  });
});

describe('a long section', () => {
  /** Forty paragraphs of several lines, most of them off screen. */
  function long(): LoroDoc {
    const doc = new LoroDoc();
    const root = rootNode(doc, SECTION);
    for (let index = 0; index < 40; index++) {
      const id = `par-${String(index).padStart(8, '0')}`;
      const paragraph = insertNode(root.children, index, 'paragraph', { id });
      const words = Array.from({ length: 60 }, (_, word) => `word${String((index * word) % 7)}`);
      insertTextRun(paragraph.children, 0).insert(0, words.join(' '));
    }
    doc.commit();
    return doc;
  }

  const frame = (): Promise<unknown> => new Promise((resolve) => requestAnimationFrame(resolve));

  /** Where the caret is after each of the keys, pressed from the end of the tenth paragraph. */
  async function walk(skip: boolean, keys: readonly string[]): Promise<number[]> {
    const prose = await mount(long());
    const { editor } = prose;
    const stage = editor.view.dom.closest('div:not(.prose-editor)')?.parentElement;
    stage?.classList.toggle(SKIP_OFF_SCREEN, skip);
    let end = 0;
    for (let index = 0; index < 10; index++) end += editor.state.doc.child(index).nodeSize;
    const caret = TextSelection.create(editor.state.doc, end - 1);
    editor.view.focus();
    editor.view.dispatch(editor.state.tr.setSelection(caret).scrollIntoView());
    await frame();
    await frame();
    // A paragraph that was never on screen has the height prose.css guesses, 20rem.
    const guessed = [...editor.view.dom.querySelectorAll('p')].filter(
      (paragraph) => paragraph.getBoundingClientRect().height === 320,
    );
    expect(guessed.length > 10).toBe(skip);
    const carets: number[] = [];
    for (const key of keys) {
      await userEvent.keyboard(key);
      // Native caret moves reach ProseMirror through `selectionchange`, a task later.
      await frame();
      await frame();
      carets.push(editor.state.selection.head);
    }
    return carets;
  }

  it('M00-11a the caret walks into paragraphs the browser skipped as into any other', async () => {
    const keys = [
      ...Array.from({ length: 20 }, () => '{ArrowDown}'),
      ...Array.from({ length: 40 }, () => '{ArrowUp}'),
      ...['{PageDown}', '{PageDown}', '{ArrowDown}', '{PageUp}', '{ArrowUp}'],
      ...['{Control>}{End}{/Control}', '{ArrowUp}', '{ArrowLeft}'],
      ...['{Control>}{Home}{/Control}', '{ArrowDown}', '{ArrowRight}'],
    ];
    const laidOut = await walk(false, keys);
    const skipped = await walk(true, keys);
    expect(new Set(laidOut).size).toBeGreaterThan(40);
    expect(skipped).toEqual(laidOut);
  });
});

describe('two devices', () => {
  /** The other device types at the end of the second paragraph, and its update arrives. */
  async function remoteEdit(doc: LoroDoc, other: LoroDoc): Promise<void> {
    const remote = await mount(other);
    remote.editor.view.dispatch(
      remote.editor.state.tr.insertText('!', remote.editor.state.doc.content.size - 1),
    );
    doc.import(other.export({ mode: 'update', from: doc.oplogVersion() }));
    // loro-prosemirror restores the selection in a task of its own.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  it('M00-11a a change from elsewhere leaves the caret in front of a citation alone', async () => {
    const doc = section(1n);
    const other = copyOf(doc, 2n);
    const prose = await mount(doc);
    caretAfter(prose, 'Bef');
    await remoteEdit(doc, other);
    expect(shown(prose)).toMatch(/\|Second\.!$/);
    expect(beforeCaret(prose)).toBe('Bef');
  });

  it('M00-11a records a gap: a change from elsewhere moves the caret behind a citation before it', async () => {
    const doc = section(1n);
    const other = copyOf(doc, 2n);
    const prose = await mount(doc);
    caretAfter(prose, ' mid');
    await remoteEdit(doc, other);
    // loro-prosemirror looks for the caret in the paragraph's first run of text only (ADR-0004), so
    // the next typed words land in front of the citation. Should this ever be " mid", the gap closed.
    expect(beforeCaret(prose)).toBe('Before ');
  });
});
