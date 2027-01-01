// What a section as one Loro text promises (M00-11k), each promise by itself; the properties that
// mix them are in section.prop.test.ts. The first group is about Loro alone.
import { splitBlock } from '@tiptap/pm/commands';
import { Slice } from '@tiptap/pm/model';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import { ReplaceAroundStep } from '@tiptap/pm/transform';
import { type Cursor, LoroDoc, type LoroEventBatch, UndoManager, type Value } from 'loro-crdt';
import { describe, expect, it, vi } from 'vitest';
import { foreignTransaction } from '../loro-binding.ts';
import { UndoSteps } from '../undo-steps.ts';
import { sync } from '../testing/bound-device.ts';
import { isForeign, sectionKey, sectionPlaces } from './binding.ts';
import { Device, said, schema, SECTION, shown } from './testing.ts';
import type { Attributes } from './lines.ts';
import { ATOM_CHARACTER, attributesAt, configureText, ownMark, readAttributes } from './text.ts';

let seed = 0;
const random = (bytes: Uint8Array<ArrayBuffer>): Uint8Array =>
  bytes.map(() => (seed = (seed * 75 + 74) % 65537) % 256);

const paragraph = (id: string, text: string): { insert: string; attributes?: Attributes }[] => [
  { insert: '\n', attributes: { p: { id } } },
  ...(text === '' ? [] : [{ insert: text }]),
];

/** Two devices with the same section, one paragraph per text. */
function devices(...texts: string[]): [Device, Device] {
  const origin = new LoroDoc();
  origin.setPeerId(9n);
  configureText(origin);
  origin
    .getText(SECTION)
    .applyDelta(texts.flatMap((text, index) => paragraph(`par-0000000${String(index + 1)}`, text)));
  origin.commit();
  return [open(origin, 1n), open(origin, 2n)];
}

function open(origin: LoroDoc, peer: bigint): Device {
  const doc = new LoroDoc();
  doc.setPeerId(peer);
  doc.import(origin.export({ mode: 'snapshot' }));
  return new Device(doc, random);
}

/** The position behind the first occurrence of `text`. */
function behind({ state }: Device, text: string): number {
  let found = -1;
  state.doc.descendants((node, pos) => {
    const index = node.text?.indexOf(text) ?? -1;
    if (found < 0 && index >= 0) found = pos + index + text.length;
  });
  if (found < 0) throw new Error(`no "${text}" in ${shown(state.doc)}`);
  return found;
}

const type = (device: Device, after: string, text: string): void => {
  device.dispatch(device.state.tr.insertText(text, behind(device, after)));
};
const caret = (device: Device, position: number): void => {
  device.dispatch(device.state.tr.setSelection(TextSelection.create(device.state.doc, position)));
};
const enter = (device: Device, position: number): void => {
  caret(device, position);
  splitBlock(device.state, (tr) => {
    device.dispatch(tr);
  });
};
const cite = (device: Device, after: string, sourceId = 'src-1'): void => {
  const node = schema.node('citation', { refs: [{ sourceId }] });
  device.dispatch(device.state.tr.insert(behind(device, after), node));
};
/** Joins the second paragraph to the first, as Backspace at its start does. */
const join = (device: Device): void => {
  device.dispatch(device.state.tr.join(device.state.doc.child(0).nodeSize));
};
/** The name of the mark that makes the character at `offset` an atom. */
const atomMark = ({ text }: Device, offset: number): string =>
  ownMark(attributesAt(text, offset), 'atom') ?? '';
const ids = ({ state }: Device): unknown[] =>
  state.doc.children.map(({ attrs }): unknown => attrs['id']);

function both(a: Device, b: Device): string {
  sync(a, b);
  expect(said(a.state.doc)).toEqual(said(b.state.doc));
  expect(said(a.state.doc)).toEqual(said(a.stored()));
  return shown(a.state.doc);
}

describe('Loro', () => {
  it('M00-11k extends a changed mark over what another device inserts behind it, whatever its `expand` says', () => {
    const [a, b] = devices('one', 'two');
    // Without the deletion the new letters keep clear of the mark.
    b.text.mark({ start: 0, end: 1 }, 'p', { id: 'par-changed' });
    b.text.delete(1, 1);
    b.doc.commit();
    a.text.insert(1, 'xy');
    a.doc.commit();
    sync(a, b);
    expect(a.text.toDelta()[0]).toEqual({
      insert: '\nxy',
      attributes: { p: { id: 'par-changed' } },
    });
    expect(shown(a.state.doc)).toBe('xyne|two');
  });
});

describe('two devices at the same time', () => {
  it('M00-11k one joins two paragraphs, the other types in the second: both stand', () => {
    const [a, b] = devices('One is first.', 'Two is second.');
    join(a);
    type(b, 'Two is', ' really');
    expect(both(a, b)).toBe('One is first.Two is really second.');
  });

  it('M00-11k one presses Enter, the other types behind the place: both stand', () => {
    const [a, b] = devices('One is first.');
    enter(a, behind(a, 'One'));
    type(b, 'One is', ' surely');
    expect(both(a, b)).toBe('One| is surely first.');
  });

  it('M00-11k one inserts a citation, the other types behind the place: the words stay behind it', () => {
    const [a, b] = devices('One is first.');
    cite(a, 'One is');
    type(b, 'first', ' again');
    expect(both(a, b)).toBe('One is[citation] first again.');
  });

  it('M00-11k both change one citation: both versions stand, for the author to choose', () => {
    const [a, b] = devices('One is first.');
    cite(a, 'One is');
    sync(a, b);
    for (const [device, sourceId] of [[a, 'src-a'] as const, [b, 'src-b'] as const])
      device.dispatch(
        device.state.tr.setNodeAttribute(behind(device, 'One is'), 'refs', [{ sourceId }]),
      );
    expect(both(a, b)).toBe('One is[citation][citation] first.');
  });

  it('M00-11k both start an empty section: a paragraph each', () => {
    const [a, b] = devices();
    a.dispatch(a.state.tr.insertText('from a', 1));
    b.dispatch(b.state.tr.insertText('from b', 1));
    expect(both(a, b)).toBe('from a|from b');
    expect(new Set(ids(a)).size).toBe(2);
  });

  it('M00-11k records a limit: words typed in a paragraph that the other device moves stay where it was', () => {
    const [a, b] = devices('One.', 'Two.', 'Three.');
    const two = a.state.doc.child(1);
    const from = a.state.doc.child(0).nodeSize;
    a.dispatch(a.state.tr.delete(from, from + two.nodeSize).insert(0, two));
    type(b, 'Two', ' typed');
    expect(both(a, b)).toBe('Two.|One. typed|Three.');
  });
});

describe('undo beside another device’s change', () => {
  const undoOf = ({ doc }: Device): UndoManager =>
    new UndoManager(doc, { mergeInterval: 0, excludeOriginPrefixes: ['sys:'] });

  it('M00-11k of a citation leaves the one that the other device puts right behind it', () => {
    const [a, b] = devices('One.');
    const manager = undoOf(b);
    cite(b, 'One');
    sync(a, b);
    a.dispatch(a.state.tr.insert(5, schema.node('citation', { refs: [{ sourceId: 'src-2' }] })));
    // Later than the other's citation by Loro's clock, which decides whose mark counts.
    type(b, '.', ' And more.');
    manager.undo();
    manager.undo();
    expect(both(a, b)).toBe('One[citation].');
    manager.redo();
    expect(both(a, b)).toBe('One[citation][citation].');
  });

  it('M00-11k of a new paragraph leaves the one that the other device starts right behind it', () => {
    const [a, b] = devices('One.', 'Two.');
    const manager = undoOf(b);
    enter(b, behind(b, 'One.'));
    sync(a, b);
    enter(a, behind(a, 'One.') + 2);
    for (const word of [' And', ' more', '.']) type(b, 'Two.', word);
    for (let step = 0; step < 4; step += 1) manager.undo();
    expect(both(a, b)).toBe('One.||Two.');
    expect(new Set(ids(a)).size).toBe(3);
  });

  it('M00-11k new attributes of a paragraph do not reach the one started right behind it', () => {
    const [a, b] = devices('', 'Two.');
    enter(a, 1);
    b.dispatch(b.state.tr.setNodeAttribute(0, 'id', 'par-0000000z'));
    expect(both(a, b)).toBe('||Two.');
    expect(ids(a)[0]).toBe('par-0000000z');
    expect(new Set(ids(a)).size).toBe(3);
  });

  it('M00-11k every new paragraph and atom has a mark with a name of its own', () => {
    const [a, b] = devices('One two three.');
    for (const device of [a, b])
      for (const word of ['One', 'two', 'three']) {
        cite(device, word);
        enter(device, behind(device, word));
      }
    // Several at once, and in one change that is not committed in between.
    const pasted = [1, 2].map(() =>
      schema.node('paragraph', null, [schema.node('footnote', { id: 'fnt-1' })]),
    );
    a.dispatch(a.state.tr.insert(0, pasted));
    sync(a, b);
    const names = a.text.toDelta().flatMap(({ attributes = {} }) => Object.keys(attributes));
    expect(names).toHaveLength(1 + 2 * 6 + 4);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('what must not happen', () => {
  it('M00-11k a write that somebody forgot to commit is not told twice', () => {
    const [a, b] = devices('One.');
    cite(a, 'One');
    sync(a, b);
    a.text.mark({ start: 4, end: 5 }, atomMark(a, 4), { type: 'footnote', id: 'fnt-00000001' });
    b.text.insert(1, 'Remote ');
    a.doc.import(b.doc.export({ mode: 'update' }));
    expect(both(a, b)).toBe('Remote One[footnote].');
  });

  it('M00-11k a change that meets one of the author’s not yet written is refused, not misplaced', () => {
    const [a, b] = devices('One.');
    type(b, 'One', ' more');
    // Drawing the letter failed, so that the binding never got to write it.
    a.apply(a.state.tr.insertText('X', 1));
    const event: LoroEventBatch = { by: 'import', from: [], to: [], events: [] };
    expect(() => foreignTransaction(a.binding, a.state, event)).toThrow('not written');
  });

  it('M00-11k a transaction counts as written only once Loro has it', () => {
    const [a] = devices('One.');
    a.apply(a.state.tr.insertText('X', 1));
    vi.spyOn(a.text, 'applyDelta').mockImplementationOnce(() => {
      throw new Error('no');
    });
    expect(() => {
      a.dispatch(a.state.tr);
    }).toThrow('no');
    expect(sectionKey.getState(a.state)?.pending?.isWritten).toBe(false);
    a.dispatch(a.state.tr);
    expect(sectionKey.getState(a.state)?.pending?.isWritten).toBe(true);
    expect(shown(a.stored())).toBe('XOne.');
  });
});

describe('content', () => {
  it('M00-11k opening a section and a change from elsewhere write nothing to Loro', () => {
    const [a, b] = devices('One.', 'Two.');
    const opened = b.doc.opCount();
    expect(opened).toBe(a.doc.opCount());
    enter(a, behind(a, 'One'));
    cite(a, 'Two');
    b.doc.import(a.doc.export({ mode: 'update' }));
    expect(shown(b.state.doc)).toBe('One|.|Two[citation].');
    expect(b.doc.opCount()).toBe(a.doc.opCount());
    expect(b.doc.getPendingTxnLength()).toBe(0);
  });

  it('M00-11k what a newer version wrote survives editing around it: atoms, marks and attributes', () => {
    const origin = new LoroDoc();
    origin.setPeerId(9n);
    configureText(origin);
    const poem = { id: 'par-00000001', rhyme: 'aabb' };
    const map = { type: 'map', place: 'Jena' };
    origin
      .getText(SECTION)
      .applyDelta([
        { insert: '\n', attributes: { p: poem } },
        { insert: 'One ' },
        { insert: 'glows', attributes: { glow: 3 } },
        { insert: ATOM_CHARACTER, attributes: { atom: map } },
        { insert: ' here.' },
      ]);
    origin.commit();
    const device = open(origin, 1n);
    expect(shown(device.state.doc)).toBe('One glows[unknown] here.');
    type(device, 'glo', 'o');
    device.dispatch(device.state.tr.setNodeAttribute(0, 'id', 'par-00000002'));
    device.dispatch(device.state.tr.addMark(1, 8, schema.mark('bold')));
    enter(device, behind(device, 'One'));
    const delta = device.text.toDelta();
    expect(delta[0]).toEqual({ insert: '\n', attributes: { p: { ...poem, id: 'par-00000002' } } });
    // Bold ends in the middle of the word; the letter typed into it glows like those around it.
    expect(delta.filter(({ attributes }) => attributes?.['glow'] === 3)).toEqual([
      { insert: 'glo', attributes: { glow: 3, bold: true } },
      { insert: 'ows', attributes: { glow: 3 } },
    ]);
    expect(delta).toContainEqual({ insert: ATOM_CHARACTER, attributes: { atom: map } });
  });

  it('M00-11k an emoji typed between two others gets the mark both have, and only that', () => {
    const [a] = devices('One 😀😎 two.');
    a.text.mark({ start: 5, end: 9 }, 'glow', 'on');
    a.doc.commit();
    type(a, 'One 😀', '🙂');
    type(a, 'One ', 'x');
    type(a, '😎', 'y');
    expect(a.text.toDelta().slice(1)).toEqual([
      { insert: 'One x' },
      { insert: '😀🙂😎', attributes: { glow: 'on' } },
      { insert: 'y two.' },
    ]);
  });

  let deep: Value = 'x';
  for (let level = 0; level < 2000; level += 1) deep = [deep];
  it.each<[string, Value]>([
    ['a formula that is no text', { type: 'mathInline', tex: { toString: 1 } }],
    ['a footnote without an ID', { type: 'footnote', id: 7 }],
    ['a citation without a list', { type: 'citation', refs: 'src-1' }],
    ['one nested without end', { type: 'citation', refs: deep }],
    ['a kind called like an object’s own', { type: 'constructor' }],
  ])('M00-11k an atom this version cannot read is unknown to it and stays: %s', (_, atom) => {
    const [a, b] = devices('One.');
    b.text.applyDelta([{ retain: 4 }, { insert: ATOM_CHARACTER, attributes: { atom } }]);
    b.doc.commit();
    expect(both(a, b)).toBe('One[unknown].');
    type(a, 'One', ' more');
    a.dispatch(a.state.tr.addMark(1, 11, schema.mark('bold')));
    expect(both(a, b)).toBe('One more[unknown].');
    const kept = a.text.toDelta().flatMap(({ attributes }) => attributes?.['atom'] ?? []);
    // As texts: comparing the deep one value by value would overflow the stack.
    expect(JSON.stringify(kept.slice(0, 1))).toBe(JSON.stringify([atom]));
  });

  it.each<[Value]>([['x'], [1], [true], [[]]])(
    'M00-11k a paragraph’s mark that is no record, %j, reads the same live and on opening',
    (mark) => {
      const [a, b] = devices('One.', 'Two.');
      b.text.mark({ start: 5, end: 6 }, 'p', mark);
      b.doc.commit();
      expect(both(a, b)).toBe('One.\nTwo.');
    },
  );

  it('M00-11k a mark called __proto__ is read as no other', () => {
    const [a, b] = devices('One.');
    b.text.mark({ start: 1, end: 4 }, '__proto__', { bold: true, atom: {} });
    b.doc.commit();
    expect(both(a, b)).toBe('One.');
    expect(a.state.doc.firstChild?.firstChild?.marks).toEqual([]);
  });

  it('M00-11k a flood of paragraphs without IDs is drawn at once, and they get theirs bit by bit', () => {
    const [a, b] = devices('One.');
    b.text.applyDelta([{ retain: 5 }, { insert: '\n'.repeat(1200), attributes: { p: {} } }]);
    b.doc.commit();
    const steps: number[] = [];
    const { state } = a;
    a.state = state.reconfigure({
      plugins: [
        ...state.plugins,
        new Plugin({
          state: { init: () => null, apply: (tr) => (steps.push(tr.steps.length), null) },
        }),
      ],
    });
    sync(a, b);
    // The one the author types in first.
    a.dispatch(a.state.tr.insertText('y', a.state.doc.content.size - 1));
    expect(ids(a).at(-1)).toMatch(/^par-.{8}$/);
    expect(new Set(ids(a)).size).toBeLessThan(60);
    for (let round = 0; round < 24; round += 1) type(a, 'One', 'x');
    expect(Math.max(...steps)).toBeLessThanOrEqual(500);
    expect(new Set(ids(a)).size).toBe(1201);
    expect(a.state.doc.eq(a.stored())).toBe(true);
  });

  it('M00-11k a line feed pasted as text stays text', () => {
    const [a, b] = devices('One.');
    a.dispatch(a.state.tr.insert(4, schema.text('\n\uFFFC')));
    a.dispatch(a.state.tr.insert(1, schema.text('\n', [schema.mark('bold')])));
    expect(both(a, b)).toBe('\nOne\n\uFFFC.');
  });

  it('M00-11k new attributes leave a paragraph’s line feed the same character', () => {
    const [a] = devices('One.', 'Two.');
    const lineFeed = a.text.getCursor(5);
    a.dispatch(a.state.tr.setNodeMarkup(6, undefined, { id: 'par-0000000z' }));
    expect(lineFeed && a.doc.getCursorPos(lineFeed)).toMatchObject({ offset: 5 });
    expect(lineFeed && a.doc.getCursorPos(lineFeed)?.update).toBeUndefined();
    expect(a.stored().child(1).attrs).toMatchObject({ id: 'par-0000000z' });
  });

  it('M00-11k shows it, too, when a peer rewrites the mark of a character, which this version never does', () => {
    const [a, b] = devices('One is first.', 'Two.');
    cite(a, 'One');
    sync(a, b);
    a.text.mark({ start: 4, end: 5 }, atomMark(a, 4), { type: 'footnote', id: 'fnt-00000001' });
    a.doc.commit();
    expect(both(a, b)).toBe('One[footnote] is first.|Two.');
    b.text.unmark({ start: 15, end: 16 }, 'p');
    b.doc.commit();
    expect(both(a, b)).toBe('One[footnote] is first.\nTwo.');
  });

  it('M00-11k one step that changes two places writes both, and leaves what is between them', () => {
    const [a, b] = devices('One two three.');
    const two = a.text.getCursor(5);
    a.dispatch(a.state.tr.step(new ReplaceAroundStep(1, 15, 5, 8, Slice.empty, 0)));
    expect(both(a, b)).toBe('two');
    expect(two && a.doc.getCursorPos(two)).toMatchObject({ offset: 1 });
  });

  it('M00-11k an atom keeps what a newer version wrote into it when this one changes it', () => {
    const [a, b] = devices('One.');
    const known = { type: 'citation', refs: [], mode: 'normal' };
    const newer = { atom: { ...known, hint: 'newer' }, glow: 'on', bold: true };
    b.text.applyDelta([{ retain: 4 }, { insert: ATOM_CHARACTER, attributes: newer }]);
    b.doc.commit();
    sync(a, b);
    a.dispatch(a.state.tr.setNodeMarkup(4, undefined, { refs: [], mode: 'in-text' }));
    const stored = (): Attributes => readAttributes(attributesAt(a.text, 4));
    expect(stored()).toEqual({ ...newer, atom: { ...newer.atom, mode: 'in-text' } });
    // Another kind of atom takes nothing over from the one it replaces.
    const formula = a.state.schema.node('mathInline', { tex: 'x' });
    a.dispatch(a.state.tr.replaceWith(4, 5, formula));
    expect(stored()).toEqual({ atom: { type: 'mathInline', tex: 'x' } });
    expect(both(a, b)).toBe('One[mathInline].');
  });

  it('M00-11k a character outside the BMP can be formatted by itself', () => {
    const [a, b] = devices('One 😀.');
    a.dispatch(a.state.tr.addMark(5, 7, schema.mark('bold')));
    expect(both(a, b)).toBe('One 😀.');
    expect(a.text.toDelta()[2]).toEqual({ insert: '😀', attributes: { bold: true } });
  });

  it('M00-11k keeps no transaction once it is written', () => {
    const [a] = devices('One.');
    for (const text of ['x', 'y', 'z']) type(a, 'One', text);
    expect(sectionKey.getState(a.state)?.pending).toMatchObject({
      isWritten: true,
      earlier: undefined,
    });
  });
});

describe('sentence anchors', () => {
  it('M00-11k stay on their character through a citation, Enter, a joined paragraph and a deleted sentence', () => {
    const [a] = devices('One is first. Two is second.', 'Three is third.');
    const cursor = (words: string): (() => string | undefined) => {
      const anchor = a.text.getCursor(a.text.toString().indexOf(words));
      if (!anchor) throw new Error('no cursor');
      return () => {
        const found = a.doc.getCursorPos(anchor);
        return found?.update ? undefined : a.text.toString().slice(found?.offset).slice(0, 5);
      };
    };
    const two = cursor('Two');
    const three = cursor('Three');
    cite(a, 'One');
    enter(a, behind(a, 'first. '));
    expect([two(), three()]).toEqual(['Two i', 'Three']);
    a.dispatch(a.state.tr.join(a.state.doc.child(0).nodeSize + a.state.doc.child(1).nodeSize));
    expect(shown(a.state.doc)).toBe('One[citation] is first. |Two is second.Three is third.');
    expect([two(), three()]).toEqual(['Two i', 'Three']);
    // Both sentences start with T: a difference of texts would keep the wrong one.
    const from = behind(a, 'Two') - 3;
    a.dispatch(a.state.tr.delete(from, behind(a, 'second.')));
    expect([two(), three()]).toEqual([undefined, 'Three']);
  });

  it('M00-11k undo carries what its owner hands it, such as the name of the command and an anchor', () => {
    const [a] = devices('One is first. Two is second.');
    const manager = new UndoManager(a.doc, { mergeInterval: 0 });
    const anchorAt = (): Cursor | undefined => a.text.getCursor(a.text.toString().indexOf('Two'));
    const steps: unknown[] = [];
    let anchor = anchorAt();
    let command = 'delete a sentence';
    const undo = new UndoSteps({
      manager,
      doc: a.doc,
      places: sectionPlaces(a.text),
      isForeign,
      owner: {
        push: () => ({ value: command, cursors: anchor ? [anchor] : [] }),
        pop: ({ value, cursors }) => {
          steps.push(value);
          [anchor] = cursors;
        },
      },
    });
    const words = (): string => {
      const found = anchor && a.doc.getCursorPos(anchor);
      return found?.update
        ? 'dead'
        : a.text.toString().slice(found?.offset, (found?.offset ?? 0) + 3);
    };
    undo.remember(a.state);
    a.dispatch(a.state.tr.delete(behind(a, 'Two') - 3, behind(a, 'second.')));
    expect(words()).toBe('dead');
    command = 'undo';
    undo.undo(a.state, () => undefined);
    expect(shown(a.state.doc)).toBe('One is first. Two is second.');
    expect(steps).toEqual(['delete a sentence']);
    expect(words()).toBe('Two');
    manager.free();
  });
});

describe('the caret', () => {
  const place = ({ state }: Device): string => {
    const { $from } = state.selection;
    return `${String($from.index(0))}:${$from.parent.textBetween(0, $from.parentOffset, '', '#')}`;
  };

  it('M00-11k goes along with what another device types in front of it, joins and splits', () => {
    const [a, b] = devices('One is first.', 'Two is second.');
    cite(a, 'Two');
    sync(a, b);
    caret(a, behind(a, ' is seco'));
    type(b, 'One', ' more');
    type(b, 'Two', ' 😀 more');
    sync(a, b);
    expect(place(a)).toBe('1:Two 😀 more# is seco');
    join(b);
    sync(a, b);
    expect(place(a)).toBe('0:One more is first.Two 😀 more# is seco');
    enter(b, behind(b, ' is s'));
    sync(a, b);
    expect(place(a)).toBe('1:eco');
  });

  it('M00-11k stays at its letter when the section is drawn anew', () => {
    const [a, b] = devices('One is first.', 'Two is second.', 'Three.');
    cite(a, 'One');
    sync(a, b);
    caret(a, behind(a, 'Two is'));
    type(b, 'One', ' more');
    // What no device of ours writes (above) makes the binding read the whole section.
    b.text.unmark({ start: 20, end: 21 }, 'p');
    b.text.insert(0, 'New ');
    b.doc.commit();
    sync(a, b);
    expect(shown(a.state.doc)).toBe('New |One more[citation] is first.\nTwo is second.|Three.');
    expect(place(a)).toBe('1:One more# is first.\nTwo is');
  });

  it('M00-11k stays behind the author’s own letters where another device types at the same place', () => {
    const [a, b] = devices('One.');
    caret(a, behind(a, 'One'));
    a.dispatch(a.state.tr.insertText(' mine'));
    type(b, 'One', ' yours');
    sync(a, b);
    a.dispatch(a.state.tr.insertText(' still'));
    expect(both(a, b)).toBe('One mine still yours.');
  });

  it('M00-11k at the start of a paragraph stays with it when another device puts one in front', () => {
    const [a, b] = devices('One.', 'Two.');
    caret(a, behind(a, 'One.') + 2);
    enter(b, behind(b, 'One.') + 2);
    sync(a, b);
    expect(place(a)).toBe('2:');
    a.dispatch(a.state.tr.insertText('x'));
    expect(both(a, b)).toBe('One.||xTwo.');
  });
});
