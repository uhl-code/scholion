// Lists, quotes and tables of a section stored as one Loro text (M00-11m), with real keys, and with
// an input method while another device works in the same list.
import { startLoro } from '@scholion/spike-crdt';
import { LoroDoc } from 'loro-crdt/web';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import type { ProseEditor } from '../prose/editor.ts';
import {
  caretAfter,
  closeEditors,
  copyOf,
  mount as mountProse,
  SECTION,
  sync,
  undo,
} from '../prose/testing.ts';
import { CAN_COMPOSE, commit, compose, CompositionCount } from '../testing/ime.ts';
import { blockSchema } from './blocks.ts';
import type { Attributes } from './lines.ts';
import { outlined, said } from './testing.ts';
import { configureText, readSection } from './text.ts';
import '../prose/prose.css';

beforeAll(async () => {
  await startLoro(() => performance.now());
});
afterEach(closeEditors);

const item = (name: string): Attributes => ({
  in: [{ type: 'bulletList', id: `par-0000000${name}` }],
});
const cell = (row: string, name: string): Attributes => ({
  in: [{ type: 'table', id: 'tbl-0000000t', row: `par-0000000${row}`, cell: `par-0000000${name}` }],
});

/** A section with one line per text. */
function section(...lines: [text: string, value?: Attributes][]): LoroDoc {
  const origin = new LoroDoc();
  origin.setPeerId(9n);
  configureText(origin);
  origin.getText(SECTION).applyDelta(
    lines.flatMap(([text, value], index) => [
      {
        insert: '\n',
        attributes: {
          [`p:${String(index)}`]: { id: `par-1000000${String(index)}`, ...value },
        },
      },
      { insert: text },
    ]),
  );
  origin.commit();
  return copyOf(origin, 1n);
}

const mount = (doc: LoroDoc): Promise<ProseEditor> =>
  mountProse(doc, { source: { doc, text: doc.getText(SECTION), blocks: true } });

/** What the editor shows, once it is certain that Loro holds the same. */
function both({ editor }: ProseEditor, doc: LoroDoc): string {
  editor.state.doc.check();
  const stored = readSection(blockSchema(), doc.getText(SECTION).toDelta()).doc;
  expect(said(editor.state.doc)).toEqual(said(stored));
  return outlined(editor.state.doc);
}

async function keys({ editor }: ProseEditor, text: string): Promise<void> {
  editor.view.focus();
  await userEvent.keyboard(text);
}

describe('one editor', () => {
  it('M00-11m Enter, Tab, Shift+Tab and Backspace work in a list, and undo takes them back', async () => {
    const doc = section(['One', item('a')], ['Two', item('b')], ['Three']);
    const prose = await mount(doc);
    caretAfter(prose, 'Two');
    await keys(prose, '{Enter}new{Tab}');
    expect(both(prose, doc)).toBe(
      'bulletList(listItem(One), listItem(Two, bulletList(listItem(new)))) | Three',
    );
    await keys(prose, '{Shift>}{Tab}{/Shift}er{Enter}{Enter}out');
    expect(both(prose, doc)).toBe(
      'bulletList(listItem(One), listItem(Two), listItem(newer)) | out | Three',
    );
    await keys(prose, '{Backspace}{Backspace}{Backspace}');
    // The empty paragraph becomes an item, then a paragraph in the one before, then it is gone.
    await keys(prose, '{Backspace}{Backspace}{Backspace}');
    expect(both(prose, doc)).toBe(
      'bulletList(listItem(One), listItem(Two), listItem(newer)) | Three',
    );
    // More often than there are steps: the last ones find nothing to undo.
    for (let step = 0; step < 12; step += 1) await undo(prose);
    expect(both(prose, doc)).toBe('bulletList(listItem(One), listItem(Two)) | Three');
  });

  it('M00-11m typing in a cell and a quote stays there', async () => {
    const doc = section(
      ['A', cell('1', 'a')],
      ['B', cell('1', 'b')],
      ['Said', { in: [{ type: 'blockquote', id: 'par-0000000q' }] }],
    );
    const prose = await mount(doc);
    caretAfter(prose, 'A');
    await keys(prose, 'a{Enter}more');
    caretAfter(prose, 'Said');
    await keys(prose, ' so');
    expect(both(prose, doc)).toBe(
      'table(tableRow(tableCell(Aa, more), tableCell(B))) | blockquote(Said so)',
    );
    expect(prose.editor.view.dom.querySelectorAll('table tr td')).toHaveLength(2);
  });
});

describe('while another device works in the same list', () => {
  it.runIf(CAN_COMPOSE)(
    'M00-11m an item it splits and one it indents leave the composition in a third alone',
    async () => {
      const doc = section(
        ['One', item('a')],
        ['Two', item('b')],
        ['Three', item('c')],
        ['Four', item('d')],
      );
      const other = copyOf(doc, 2n);
      const theirs = await mount(other);
      caretAfter(theirs, 'On');
      await keys(theirs, '{Enter}');
      caretAfter(theirs, 'Four');
      await keys(theirs, '{Tab}');
      theirs.destroy();
      const prose = await mount(doc);
      caretAfter(prose, 'Two');
      const count = new CompositionCount();
      await compose('に', 'にほ');
      sync(doc, other);
      await compose('にほん', '日本');
      await commit('日本');
      count.stop();
      expect(both(prose, doc)).toBe(
        'bulletList(listItem(On), listItem(e), listItem(Two日本), ' +
          'listItem(Three, bulletList(listItem(Four))))',
      );
      expect(count).toMatchObject({ started: 1, ended: 1, brokenOff: 0 });
    },
  );

  it('M00-11m the caret stays at its letter when the list is drawn anew', async () => {
    const doc = section(['One', item('a')], ['Two', item('b')]);
    const other = copyOf(doc, 2n);
    const theirs = await mount(other);
    caretAfter(theirs, 'Two');
    await keys(theirs, '{Tab}');
    caretAfter(theirs, 'On');
    await keys(theirs, '{Enter}');
    theirs.destroy();
    const prose = await mount(doc);
    caretAfter(prose, 'Tw');
    sync(doc, other);
    await keys(prose, 'X');
    expect(both(prose, doc)).toBe(
      'bulletList(listItem(On), listItem(e, bulletList(listItem(TwXo))))',
    );
  });
});
