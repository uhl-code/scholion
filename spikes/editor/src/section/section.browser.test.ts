// The prose editor on a section stored as one Loro text (M00-11k), with real keys: the gaps that
// M00-11a and M00-11f recorded with loro-prosemirror (../prose/*.browser.test.ts), closed.
import { Plugin } from '@tiptap/pm/state';
import { startLoro } from '@scholion/spike-crdt';
import { LoroDoc } from 'loro-crdt/web';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import type { ProseEditor } from '../prose/editor.ts';
import { CAN_COMPOSE, commit, compose, CompositionCount } from '../testing/ime.ts';
import {
  caretAfter,
  caretAt,
  closeEditors,
  copyOf,
  mount as mountProse,
  SECTION,
  shown,
  sync,
  undo,
} from '../prose/testing.ts';
import type { Attributes } from './lines.ts';
import { said } from './testing.ts';
import { configureText, readSection } from './text.ts';
import { sectionSchema } from './schema.ts';
import '../prose/prose.css';

beforeAll(async () => {
  await startLoro(() => performance.now());
});
afterEach(() => {
  vi.restoreAllMocks();
  closeEditors();
});

const citation = {
  insert: '\uFFFC',
  attributes: { atom: { type: 'citation', refs: [{ sourceId: 'src-1' }] } },
};

/** A section; `#` stands for a citation. */
function section(...paragraphs: string[]): LoroDoc {
  const origin = new LoroDoc();
  origin.setPeerId(9n);
  configureText(origin);
  const runs = paragraphs.flatMap((text, index): { insert: string; attributes?: Attributes }[] => [
    { insert: '\n', attributes: { p: { id: `par-0000000${String(index + 1)}` } } },
    ...text
      .split(/(#)/u)
      .filter((part) => part !== '')
      .map((part) => (part === '#' ? citation : { insert: part })),
  ]);
  origin.getText(SECTION).applyDelta(runs);
  origin.commit();
  return copyOf(origin, 1n);
}

async function mount(doc: LoroDoc, onBroken?: (error: unknown) => void): Promise<ProseEditor> {
  const prose = await mountProse(doc, {
    source: { doc, text: doc.getText(SECTION) },
    ...(onBroken ? { onBroken } : {}),
  });
  opened.set(prose, doc);
  return prose;
}
const opened = new WeakMap<ProseEditor, LoroDoc>();

/** What the editor shows, once it is certain that Loro holds the same. */
function both(prose: ProseEditor): string {
  const doc = opened.get(prose);
  const stored = readSection(sectionSchema(), doc?.getText(SECTION).toDelta() ?? []).doc;
  expect(said(prose.editor.state.doc)).toEqual(said(stored));
  return shown(prose);
}

/** The text in front of the caret in its paragraph; `#` for a citation. */
const before = ({ editor }: ProseEditor): string => {
  const { $from } = editor.state.selection;
  return $from.parent.textBetween(0, $from.parentOffset, '', '#');
};

const keys = async (prose: ProseEditor, text: string): Promise<void> => {
  prose.editor.view.focus();
  await userEvent.keyboard(text);
};
const redo = (prose: ProseEditor): Promise<void> =>
  keys(prose, '{Control>}{Shift>}z{/Shift}{/Control}');

describe('one editor', () => {
  it('M00-11k typing, Enter and Backspace around a citation reach Loro as they are on screen', async () => {
    const prose = await mount(section('One# two.', 'Three.'));
    caretAfter(prose, ' two');
    await keys(prose, ' more{Enter}');
    expect(both(prose)).toBe('One[citation] two more|.|Three.');
    await keys(prose, '{Backspace}{Backspace}');
    expect(both(prose)).toBe('One[citation] two mor.|Three.');
    caretAt(prose, 4);
    await keys(prose, 'x');
    expect(both(prose)).toBe('Onex[citation] two mor.|Three.');
  });

  it('M00-11k an empty section takes the first letter, and undo and redo take it away and back', async () => {
    const prose = await mount(copyOf(new LoroDoc(), 1n));
    expect(both(prose)).toBe('');
    await keys(prose, 'a');
    expect(both(prose)).toBe('a');
    await undo(prose);
    expect(both(prose)).toBe('');
    await redo(prose);
    expect(both(prose)).toBe('a');
    await keys(prose, 'b');
    expect(both(prose)).toBe('ab');
  });

  it('M00-11k undo leaves the caret behind a citation where the change was, and redo puts it back', async () => {
    const prose = await mount(section('One# two.', 'Three.'));
    caretAfter(prose, ' two');
    await keys(prose, 'more');
    caretAfter(prose, 'Three');
    await undo(prose);
    expect(both(prose)).toBe('One[citation] two.|Three.');
    expect(before(prose)).toBe('One# two');
    await redo(prose);
    expect(both(prose)).toBe('One[citation] twomore.|Three.');
    // Where it was when undo was pressed.
    expect(before(prose)).toBe('Three');
  });

  it('M00-11k undo selects the text it brings back, also behind characters outside the BMP', async () => {
    const doc = section('Yes# and today it rains.');
    const prose = await mount(doc);
    const start = prose.editor.state.doc.textBetween(0, 24, '', '#').indexOf('today') + 1;
    prose.editor.commands.setTextSelection({ from: start, to: start + 5 });
    await keys(prose, 'x');
    expect(both(prose)).toBe('Yes[citation] and x it rains.');
    const other = copyOf(doc, 2n);
    configureText(other);
    other.getText(SECTION).insert(1, '😀');
    other.commit();
    sync(doc, other);
    await undo(prose);
    expect(both(prose)).toBe('😀Yes[citation] and today it rains.');
    const { from, to } = prose.editor.state.selection;
    expect(prose.editor.state.doc.textBetween(from, to)).toBe('today');
  });
});

describe('with another device', () => {
  it('M00-11k typing goes on where it was while the other device types in front of the caret', async () => {
    const doc = section('Der Kläger# hat gestern', 'Zwei.');
    const other = copyOf(doc, 2n);
    const [prose, theirs] = [await mount(doc), await mount(other)];
    caretAfter(prose, 'hat ges');
    await keys(prose, 'x');
    theirs.editor.commands.insertContentAt(1, 'Neu: ');
    sync(doc, other);
    expect(before(prose)).toBe('Neu: Der Kläger# hat gesx');
    await keys(prose, 'y');
    sync(doc, other);
    expect(both(prose)).toBe('Neu: Der Kläger[citation] hat gesxytern|Zwei.');
    expect(both(theirs)).toBe(shown(prose));
  });

  it('M00-11k the words typed in a paragraph stay when the other device joins it to the one before', async () => {
    const doc = section('One.', 'Two.');
    const other = copyOf(doc, 2n);
    const [prose, theirs] = [await mount(doc), await mount(other)];
    caretAt(theirs, 7);
    await keys(theirs, '{Backspace}');
    expect(both(theirs)).toBe('One.Two.');
    caretAfter(prose, 'Two');
    await keys(prose, ' typed');
    sync(doc, other);
    await keys(prose, ' on');
    sync(doc, other);
    expect(both(prose)).toBe('One.Two typed on.');
    expect(both(theirs)).toBe('One.Two typed on.');
  });

  it('M00-11k an ID that both undos bring back is repaired with the next key, and undo gets past it', async () => {
    const doc = section('One.', 'Two.');
    const other = copyOf(doc, 2n);
    const [prose, theirs] = [await mount(doc), await mount(other)];
    for (const one of [prose, theirs]) {
      const { state, view } = one.editor;
      view.dispatch(state.tr.delete(state.doc.child(0).nodeSize, state.doc.content.size));
    }
    sync(doc, other);
    expect(both(prose)).toBe('One.');
    await undo(prose);
    await undo(theirs);
    sync(doc, other);
    expect(both(prose)).toBe('One.|Two.|Two.');
    const ids = (one: ProseEditor): unknown[] =>
      one.editor.state.doc.children.map(({ attrs }): unknown => attrs['id']);
    expect(new Set(ids(prose)).size).toBe(2);
    caretAfter(prose, 'One');
    await keys(prose, 'x');
    expect(new Set(ids(prose)).size).toBe(3);
    sync(doc, other);
    expect(both(theirs)).toBe('Onex.|Two.|Two.');
    expect(ids(theirs)).toEqual(ids(prose));
    await undo(prose);
    expect(both(prose)).toBe('One.|Two.|Two.');
    // Undo takes back the letter and leaves the repair.
    expect(ids(prose)).toEqual(ids(theirs));
    await redo(prose);
    expect(both(prose)).toBe('Onex.|Two.|Two.');
    expect(ids(prose)).toEqual(ids(theirs));
  });

  it('M00-11k a closed editor no longer listens to Loro', async () => {
    const doc = section('One.');
    const prose = await mount(doc);
    prose.destroy();
    doc.getText(SECTION).insert(1, 'x');
    expect(() => {
      doc.commit();
    }).not.toThrow();
    const again = await mount(doc);
    expect(both(again)).toBe('xOne.');
  });
});

describe.runIf(CAN_COMPOSE)('while the author composes', () => {
  /** Composes 日本 behind "Hello" while "XY" arrives at `place`, before or after the last letter. */
  async function composed(place: string, waits: boolean): Promise<[string, CompositionCount]> {
    const doc = section('Hello world.', 'Second.');
    const other = copyOf(doc, 2n);
    const theirs = await mount(other);
    caretAfter(theirs, place);
    await keys(theirs, 'XY');
    theirs.destroy();
    const prose = await mount(doc);
    caretAfter(prose, 'Hello');
    const count = new CompositionCount();
    await compose('に', 'にほ');
    const arrive = (): void => {
      sync(doc, other);
    };
    if (waits) prose.whenComposed(arrive);
    else arrive();
    await compose('にほん', '日本');
    await commit('日本');
    count.stop();
    return [both(prose), count];
  }

  it('M00-11k a change in another paragraph leaves the composition alone, without waiting', async () => {
    const [text, count] = await composed('Second', false);
    expect(text).toBe('Hello日本 world.|SecondXY.');
    expect(count).toMatchObject({ started: 1, ended: 1, brokenOff: 0 });
  });

  it.each([
    ['H', 'HXYello日本 world.|Second.'],
    ['Hello', 'Hello日本XY world.|Second.'],
    ['worl', 'Hello日本 worlXYd.|Second.'],
  ])(
    'M00-11k a change behind "%s" in the same paragraph waits: both texts stand',
    async (place, expected) => {
      const [text, count] = await composed(place, true);
      expect(text).toBe(expected);
      expect(count).toMatchObject({ started: 1, ended: 1, brokenOff: 0 });
    },
  );
});

describe('when the editor and the text drift apart', () => {
  it('M00-11k a letter that could not be written makes the editor read-only and is not misplaced later', async () => {
    const doc = section('One.', 'Two.');
    const broken: unknown[] = [];
    const prose = await mount(doc, (error) => broken.push(error));
    let fails = true;
    const drawing = new Plugin({
      view: () => ({
        update: () => {
          if (!fails) return;
          fails = false;
          throw new Error('cannot draw');
        },
      }),
    });
    prose.editor.registerPlugin(drawing, (plugin, plugins) => [plugin, ...plugins]);
    fails = true;
    const { view } = prose.editor;
    expect(() => {
      view.dispatch(view.state.tr.insertText('MINE', 2));
    }).toThrow('cannot draw');
    const other = copyOf(doc, 2n);
    const text = other.getText(SECTION);
    text.insert(1, 'remote ');
    other.commit();
    doc.import(other.export({ mode: 'update' }));
    expect(broken).toHaveLength(1);
    expect(prose.editor.isEditable).toBe(false);
    // The author's word is still there to be copied, and Loro has the other's only.
    expect(shown(prose)).toContain('OMINEne.');
    view.dispatch(view.state.tr.insertText('B', 1));
    await undo(prose);
    expect(doc.getText(SECTION).toString()).toBe('\nremote One.\nTwo.');
    expect(broken).toHaveLength(1);
  });

  it('M00-11k a change of the text that nobody committed is noticed at the next letter', async () => {
    const doc = section('One.');
    const broken: unknown[] = [];
    const prose = await mount(doc, (error) => broken.push(error));
    doc.getText(SECTION).insert(1, 'Command ');
    caretAfter(prose, 'One');
    await keys(prose, 'x');
    expect(broken).toHaveLength(1);
    expect(prose.editor.isEditable).toBe(false);
  });

  it('M00-11k what cannot be drawn is shown as unknown, and typing next to it is stored', async () => {
    const doc = section('One and the rest.');
    const other = copyOf(doc, 2n);
    configureText(other);
    const atom = { type: 'mathInline', tex: { toString: 1, valueOf: 1 } };
    other.getText(SECTION).applyDelta([{ retain: 4 }, { insert: '\uFFFC', attributes: { atom } }]);
    other.commit();
    const prose = await mount(doc);
    doc.import(other.export({ mode: 'update' }));
    caretAfter(prose, 'rest');
    await keys(prose, ' of it');
    expect(both(prose)).toBe('One[unknown] and the rest of it.');
    expect(document.querySelectorAll('.prose-unknown')).toHaveLength(1);
  });
});

describe('Loro’s panic in undo', () => {
  it('M00-11k typing meets it; the editor then shows no letter that nobody stores, and opens again from storage', async () => {
    // The case of M00-10d, as ../prose/undo.browser.test.ts has it.
    const a = section('ab');
    const b = copyOf(a, 2n);
    const stored = [a.export({ mode: 'snapshot' })];
    for (const doc of [a, b]) doc.subscribeLocalUpdates((update) => stored.push(update));
    const broken: unknown[] = [];
    const prose = await mount(a, (error) => broken.push(error));
    const other = await mount(b);
    const type = ({ editor }: ProseEditor, text: string, from: number, to: number): void => {
      editor.view.dispatch(editor.state.tr.insertText(text, from, to));
    };
    caretAfter(prose, 'a');
    await keys(prose, '{Backspace}');
    type(other, 'c😀', 1, 1);
    a.import(b.export({ mode: 'update', from: a.oplogVersion() }));
    type(other, '', 2, 4);
    type(prose, 'a', 1, 1);
    await undo(prose);
    sync(a, b);
    type(prose, 'de', 1, 1);
    type(other, 'f', 1, other.editor.state.doc.content.size - 1);
    sync(a, b);
    // The other device replaced its text before it saw "de", which therefore stays.
    expect(both(other)).toBe('def');

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (let step = 0; step < 4 && broken.length === 0; step++) await undo(prose);
    expect(broken.map(String)).toEqual([expect.stringMatching(/RuntimeError: unreachable/i)]);
    const updates = stored.length;
    await keys(prose, 'no');
    expect(shown(prose)).toBe('f');
    expect(prose.editor.view.dom.textContent).toBe('f');
    expect(stored).toHaveLength(updates);
    expect(() => {
      prose.destroy();
    }).not.toThrow();

    const doc = new LoroDoc();
    doc.setPeerId(5n);
    configureText(doc);
    doc.importBatch(stored);
    const again = await mount(doc);
    caretAfter(again, 'f');
    await keys(again, 'g');
    expect(both(again)).toBe('fg');
    await undo(again);
    expect(both(again)).toBe('f');
  });
});
