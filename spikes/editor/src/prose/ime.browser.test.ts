// Input methods in the prose editor (M00-11b, ADR-0004), in Chromium (testing/ime.ts): what is
// composed stands once, and the same, in the editor, on the page, in Loro and on the other device.
import { insertNode, insertTextRun, rootNode, startLoro } from '@scholion/spike-crdt';
import type { JSONContent } from '@tiptap/core';
import { TextSelection, type Transaction } from '@tiptap/pm/state';
import type { LoroDoc } from 'loro-crdt/web';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import {
  CAN_COMPOSE,
  commit,
  compose,
  composeOver,
  CompositionCount,
  japanese,
  korean,
  pressWhileComposing,
  touch,
} from '../testing/ime.ts';
import { ProseAnchors } from './anchors.ts';
import type { ProseEditor } from './editor.ts';
import {
  caretAfter,
  caretAt,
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

let count: CompositionCount;

beforeAll(async () => {
  await startLoro(() => performance.now());
});
beforeEach(() => {
  count = new CompositionCount();
});
afterEach(() => {
  count.stop();
  closeEditors();
});

/** "Before (vgl. src-00000001 Rn. 4)[1] after **bold**." and an empty paragraph. */
function withAtoms(): LoroDoc {
  const doc = section();
  const root = rootNode(doc, SECTION);
  const first = insertNode(root.children, 0, 'paragraph', { id: 'par-00000001' });
  insertTextRun(first.children, 0).insert(0, 'Before ');
  insertNode(first.children, 1, 'citation', {
    refs: [{ sourceId: 'src-00000001', locator: 'Rn. 4', prefix: 'vgl.' }],
    mode: 'normal',
  });
  const note = insertNode(first.children, 2, 'footnote', { id: 'fnt-00000001' });
  insertTextRun(note.children, 0).insert(0, 'Note.');
  const last = insertTextRun(first.children, 3);
  last.insert(0, ' after bold.');
  last.mark({ start: 7, end: 11 }, 'bold', {});
  insertNode(root.children, 1, 'paragraph', { id: 'par-00000002' });
  doc.commit();
  return doc;
}

/** What the page shows, without its atoms, whose text is a label. */
function onPage({ editor }: ProseEditor): string {
  const copy = editor.view.dom.cloneNode(true) as HTMLElement;
  for (const atom of copy.querySelectorAll('[contenteditable="false"]')) atom.remove();
  return [...copy.querySelectorAll('p')].map((paragraph) => paragraph.textContent).join('|');
}

/** The editor, its page and an editor on another device agree on `text`. */
async function expectEverywhere(prose: ProseEditor, doc: LoroDoc, text: string): Promise<void> {
  expect(shown(prose)).toBe(text);
  expect(onPage(prose)).toBe(text.replaceAll(/\[\w+\]/g, ''));
  const other = await mount(copyOf(doc, 7n));
  expect(shown(other)).toBe(text);
  other.destroy();
}

/** The caret behind `text`, past the one ProseMirror sets 20 ms after focus (focus-window.ts). */
async function at(prose: ProseEditor, text: string): Promise<void> {
  caretAfter(prose, text);
  await wait(50);
}

describe.runIf(CAN_COMPOSE)('composing', () => {
  const PLACES: readonly (readonly [string, number, string])[] = [
    ['at the start', 1, '日本Before [citation][footnote] after bold.|'],
    ['inside a word', 4, 'Bef日本ore [citation][footnote] after bold.|'],
    ['in front of a citation', 8, 'Before 日本[citation][footnote] after bold.|'],
    ['between a citation and a footnote', 9, 'Before [citation]日本[footnote] after bold.|'],
    ['behind a footnote', 16, 'Before [citation][footnote]日本 after bold.|'],
    ['inside bold text', 25, 'Before [citation][footnote] after bo日本ld.|'],
    ['at the end', 28, 'Before [citation][footnote] after bold.日本|'],
    ['in an empty paragraph', 30, 'Before [citation][footnote] after bold.|日本'],
  ];

  /** What each input method writes, and in how many compositions. */
  const METHODS = [
    ['Japanese', japanese, '日本', 1],
    ['Korean', korean, '한글', 2],
  ] as const;

  describe.each(METHODS)('%s', (_name, write, written, compositions) => {
    it.each(PLACES)('M00-11b %s stands once, and undo takes it back whole', async (...of) => {
      const [, position, expected] = of;
      const doc = withAtoms();
      const prose = await mount(doc);
      const before = shown(prose);
      caretAt(prose, position);
      await wait(50);
      await write();
      await expectEverywhere(prose, doc, expected.replace('日本', written));
      expect(count).toMatchObject({ started: compositions, ended: compositions });
      // A step per composition at most; typed quickly, they are one.
      for (let step = 0; step < compositions && shown(prose) !== before; step++) await undo(prose);
      expect(shown(prose)).toBe(before);
    });
  });

  it.each([
    ['with a citation in it', 4, 20, 'Bef日本er bold.|', undefined],
    // ProseMirror deletes this selection before the composition starts: a step of its own.
    [
      'across two paragraphs',
      25,
      30,
      'Before [citation][footnote] after bo日本',
      '[footnote] after bo',
    ],
  ] as const)('M00-11b over a selection %s, undone without a letter left behind', async (...of) => {
    const [, from, to, expected, between] = of;
    const doc = withAtoms();
    const prose = await mount(doc);
    const before = shown(prose);
    await at(prose, 'Before');
    const { state, view } = prose.editor;
    view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
    await japanese();
    await expectEverywhere(prose, doc, expected);
    await undo(prose);
    if (between !== undefined) {
      expect(shown(prose)).toBe(`Before [citation]${between}`);
      await undo(prose);
    }
    expect(shown(prose)).toBe(before);
  });

  it('M00-11b behind a citation that starts the section', async () => {
    const doc = section();
    const first = insertNode(rootNode(doc, SECTION).children, 0, 'paragraph', {
      id: 'par-00000001',
    });
    insertNode(first.children, 0, 'citation', {
      refs: [{ sourceId: 'src-00000001' }],
      mode: 'normal',
    });
    insertTextRun(first.children, 1).insert(0, ' says so.');
    doc.commit();
    const prose = await mount(doc);
    caretAt(prose, 2);
    await wait(50);
    await japanese();
    await expectEverywhere(prose, doc, '[citation]日本 says so.');
    expect(count).toMatchObject({ started: 1, ended: 1 });
  });

  it('M00-11b Korean syllables follow each other without a gap or a double', async () => {
    const doc = section('Hello world.');
    const prose = await mount(doc);
    await at(prose, 'Hello');
    await korean();
    await userEvent.keyboard(' ');
    await expectEverywhere(prose, doc, 'Hello한글  world.');
    // Backspace takes a syllable apart, letter by letter.
    await compose('ㅎ', '하', 'ㅎ', '');
    await expectEverywhere(prose, doc, 'Hello한글  world.');
    expect(count).toMatchObject({ started: 3, ended: 3 });
  });

  it('M00-11b a composition replaces the selection, and a cancelled one leaves nothing', async () => {
    const doc = section('Hello world again.');
    const prose = await mount(doc);
    await at(prose, 'Hello');
    await compose('に', 'にほ', '');
    await expectEverywhere(prose, doc, 'Hello world again.');
    const { state, view } = prose.editor;
    view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, 7, 12)));
    await japanese();
    await expectEverywhere(prose, doc, 'Hello 日本 again.');
    await undo(prose);
    expect(shown(prose)).toBe('Hello world again.');
  });

  it('M00-11b a dead key and a word corrected by the keyboard are compositions too', async () => {
    const doc = section('Hello wrold again.');
    const prose = await mount(doc);
    await at(prose, 'wrold');
    await composeOver(6, 11, 'world');
    await commit('world');
    await expectEverywhere(prose, doc, 'Hello world again.');
    await undo(prose);
    expect(shown(prose)).toBe('Hello wrold again.');
    await at(prose, 'Hello');
    await compose('^');
    await commit('ê');
    await expectEverywhere(prose, doc, 'Helloê wrold again.');
    await undo(prose);
    expect(shown(prose)).toBe('Hello wrold again.');
  });

  it('M00-11b is one undo step, however long the author looks for the characters', async () => {
    const prose = await mount(section('Hello world.'));
    await at(prose, 'Hello ');
    await compose('に');
    await wait(600);
    await compose('にほ', 'にほん');
    await wait(600);
    await compose('日本');
    await commit('日本');
    expect(shown(prose)).toBe('Hello 日本world.');
    await undo(prose);
    expect(shown(prose)).toBe('Hello world.');
  });

  it('M00-11b keys the input method uses do nothing in the editor', async () => {
    const doc = section('Hello world.');
    const prose = await mount(doc);
    await at(prose, 'Hello');
    await userEvent.keyboard('!');
    await compose('に', 'にほ');
    for (const key of ['Enter', 'Tab', 'Backspace', 'ArrowDown', 'Escape']) {
      expect(pressWhileComposing(prose.editor.view.dom, key), key).toBe(false);
    }
    expect(pressWhileComposing(prose.editor.view.dom, 'z', true)).toBe(false);
    // ProseMirror alone would act on them again after a touch.
    touch(prose.editor.view);
    for (const key of ['Enter', 'Backspace']) {
      expect(pressWhileComposing(prose.editor.view.dom, key), key).toBe(false);
    }
    await commit('日本');
    await expectEverywhere(prose, doc, 'Hello!日本 world.');
  });

  it('M00-11b a sentence keeps its anchor when something is composed in front of it', async () => {
    const doc = section('One. Two.');
    const anchors = new ProseAnchors(doc, doc.getMap(SECTION).id);
    const prose = await mount(doc, { anchors });
    expect(anchors.set('two', 6, prose.editor.state.doc)).toBe(true);
    await at(prose, 'One. ');
    await japanese();
    expect(shown(prose)).toBe('One. 日本Two.');
    expect(anchors.place('two', prose.editor.state.doc)).toEqual({ kind: 'alive', position: 8 });
  });
});

/** The ways another device can type next to "にほ" in "Helloにほ world.". */
const ELSEWHERE: readonly (readonly [string, number, string])[] = [
  ['at the start of the paragraph', 1, 'XYHello日本 world.|Second.'],
  ['at the same place', 6, 'Hello日本XY world.|Second.'],
  ['behind', 11, 'Hello日本 worlXYd.|Second.'],
];

/** Another device types "XY" at `position` of what both had before the composition. */
async function typedElsewhere(doc: LoroDoc, position: number): Promise<LoroDoc> {
  const theirs = copyOf(doc, 2n);
  const other = await mount(theirs);
  other.editor.view.dispatch(other.editor.state.tr.insertText('XY', position));
  other.destroy();
  return theirs;
}

describe.runIf(CAN_COMPOSE)('another device types while the author composes', () => {
  it('M00-11b in another paragraph: both texts stand', async () => {
    const doc = section('Hello world.', 'Second.');
    const theirs = await typedElsewhere(doc, 22);
    const prose = await mount(doc);
    await at(prose, 'Hello');
    await compose('に', 'にほ');
    sync(doc, theirs);
    await compose('にほん', '日本');
    await commit('日本');
    await expectEverywhere(prose, doc, 'Hello日本 world.|Second.XY');
    expect(count).toMatchObject({ started: 1, ended: 1 });
  });

  it.each(ELSEWHERE)(
    'M00-11b records a gap: %s of the same paragraph, it breaks the composition off',
    async (_name, position, expected) => {
      const doc = section('Hello world.', 'Second.');
      const theirs = await typedElsewhere(doc, position);
      const prose = await mount(doc);
      await at(prose, 'Hello');
      await compose('に', 'にほ');
      sync(doc, theirs);
      await compose('にほん', '日本');
      await commit('日本');
      expect(count.brokenOff).toBe(1);
      // What was composed before stays, and the input method sends its whole text once more.
      expect(shown(prose)).not.toBe(expected);
      expect(shown(prose)).toContain('にほ');
      expect(shown(prose)).toContain('日本');
    },
  );

  it.each([
    ['the only', [], 1],
    ['the last', ['First.'], 9],
  ] as const)(
    'M00-11h in %s paragraph of a section, a change at its start does no harm, by chance',
    async (_name, before, position) => {
      const doc = section(...before, 'Hello world.');
      const theirs = await typedElsewhere(doc, position);
      const prose = await mount(doc);
      await at(prose, 'Hello');
      await compose('に', 'にほ');
      sync(doc, theirs);
      await compose('にほん', '日本');
      await commit('日本');
      // The binding draws the whole section anew, which leaves the selection in the last paragraph;
      // ProseMirror looks for the composed text there and nowhere else.
      expect(count).toMatchObject({ started: 1, ended: 1, brokenOff: 0 });
      expect(shown(prose)).toBe([...before, 'XYHello日本 world.'].join('|'));
    },
  );

  it.each(ELSEWHERE)(
    'M00-11b %s, and the change waits for the end: both texts stand',
    async (_name, position, expected) => {
      const doc = section('Hello world.', 'Second.');
      const theirs = await typedElsewhere(doc, position);
      const prose = await mount(doc);
      await at(prose, 'Hello');
      await compose('に', 'にほ');
      prose.whenComposed(() => {
        sync(doc, theirs);
      });
      await compose('にほん', '日本');
      expect(shown(prose)).toBe('Hello日本 world.|Second.');
      await commit('日本');
      await expectEverywhere(prose, doc, expected);
      expect(count).toMatchObject({ started: 1, ended: 1 });
    },
  );

  it('M00-11b a touch while composing lets nothing through early', async () => {
    const doc = section('Hello world.');
    const theirs = await typedElsewhere(doc, 1);
    const prose = await mount(doc);
    await at(prose, 'Hello');
    await compose('に', 'にほ');
    prose.whenComposed(() => {
      sync(doc, theirs);
    });
    touch(prose.editor.view);
    prose.whenComposed(() => {
      sync(doc, theirs);
    });
    await compose('にほん', '日本');
    await commit('日本');
    await expectEverywhere(prose, doc, 'XYHello日本 world.');
    expect(count).toMatchObject({ started: 1, ended: 1 });
  });

  it('M00-11b what waits comes in with the next key when the composition was broken off', async () => {
    const doc = section('Hello world.');
    const theirs = await typedElsewhere(doc, 1);
    const prose = await mount(doc);
    await at(prose, 'Hello');
    await compose('に', 'にほ');
    sync(doc, theirs);
    let imported = 0;
    prose.whenComposed(() => (imported += 1));
    expect(imported).toBe(0);
    // Broken off without an event; a key that composes nothing tells.
    const key = new KeyboardEvent('keydown', { key: 'Shift', bubbles: true });
    prose.editor.view.dom.dispatchEvent(key);
    await expect.poll(() => imported).toBe(1);
  });

  it('M00-11b a change that fails keeps neither the others nor the editor from finishing', async () => {
    const reported: unknown[] = [];
    const report = (event: ErrorEvent): void => {
      reported.push((event.error as Error).message);
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener('error', report, { capture: true });
    const prose = await mount(section('Hello world.'));
    await at(prose, 'Hello');
    await compose('に');
    let imported = 0;
    prose.whenComposed(() => {
      throw new Error('broken update');
    });
    prose.whenComposed(() => (imported += 1));
    prose.destroy();
    window.removeEventListener('error', report, { capture: true });
    expect(imported).toBe(1);
    expect(reported).toEqual(['broken update']);
  });

  it('M00-11b nothing that waited is lost when the editor closes', async () => {
    const doc = section('Hello world.');
    const prose = await mount(doc);
    await at(prose, 'Hello');
    let imported = 0;
    prose.whenComposed(() => (imported += 1));
    expect(imported).toBe(1);
    await compose('に');
    prose.whenComposed(() => (imported += 1));
    expect(imported).toBe(1);
    prose.destroy();
    expect(imported).toBe(2);
  });
});

describe.runIf(CAN_COMPOSE)(
  'what ProseMirror itself keeps of a composition, without a binding',
  () => {
    const content: JSONContent = {
      type: 'doc',
      content: ['Hello world.', 'Second.'].map((text, index) => ({
        type: 'paragraph',
        attrs: { id: `par-0000000${String(index + 1)}` },
        content: [{ type: 'text', text }],
      })),
    };
    type Change = (tr: Transaction) => Transaction;
    const CHANGES: readonly (readonly [string, Change, boolean])[] = [
      ['text in another paragraph', (tr) => tr.insertText('XY', 20), true],
      ['text at the start of the paragraph', (tr) => tr.insertText('XY', 1), true],
      ['bold text behind', (tr) => tr.addMark(10, 13, tr.doc.type.schema.mark('bold')), true],
      ['text directly in front', (tr) => tr.insertText('XY', 6), false],
      ['text behind', (tr) => tr.insertText('XY', 11), false],
      ['the ID of the paragraph', (tr) => tr.setNodeAttribute(0, 'id', 'par-0000000z'), false],
    ];

    it.each(CHANGES)('M00-11b %s', async (_name, change, goesOn) => {
      const prose = await mount(section(), { source: { content } });
      await at(prose, 'Hello');
      await compose('に', 'にほ');
      prose.editor.view.dispatch(change(prose.editor.state.tr));
      await compose('にほん', '日本');
      await commit('日本');
      expect(count.brokenOff).toBe(goesOn ? 0 : 1);
      expect(shown(prose).includes('にほ')).toBe(!goesOn);
    });
  },
);
