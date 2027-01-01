// What a sketch as a Loro tree promises (M00-11l), each promise by itself; the properties that mix
// them are in outline.prop.test.ts.
import type { Node } from '@tiptap/pm/model';
import { type Command, TextSelection } from '@tiptap/pm/state';
import { LoroDoc, LoroMap, LoroText } from 'loro-crdt';
import { describe, expect, it } from 'vitest';
import { enter, indent, joinBackward, joinForward, moveDown, moveUp, outdent } from '../edits.ts';
import { findBlock } from '../zoom.ts';
import { sketchKey } from './binding.ts';
import { sync } from '../testing/bound-device.ts';
import { Device, schema, SKETCH, shown } from './testing.ts';
import { MAX_DEPTH } from './tree.ts';
import { writeSketch } from './write.ts';

let seed = 0;
const random = (bytes: Uint8Array<ArrayBuffer>): Uint8Array =>
  bytes.map(() => (seed = (seed * 75 + 74) % 65537) % 256);

function open(origin: LoroDoc, peer: bigint): Device {
  const doc = new LoroDoc();
  doc.setPeerId(peer);
  doc.import(origin.export({ mode: 'snapshot' }));
  return new Device(doc, random);
}

/** The ID of the block whose text starts with `text`. */
const idOf = ({ state }: Device, text: string): string => idIn(state.doc, text);

function idIn(doc: Node, text: string): string {
  let id: string | undefined;
  doc.descendants((node) => {
    if (node.type.name === 'item' && node.firstChild?.textContent.startsWith(text))
      id ??= String(node.attrs['id']);
  });
  if (id === undefined) throw new Error(`no "${text}" in ${shown(doc)}`);
  return id;
}

/** Two devices with the same blocks, all on one level. */
function devices(...texts: string[]): [Device, Device] {
  const origin = new LoroDoc();
  origin.setPeerId(9n);
  const writer = new Device(origin, random);
  texts.forEach((text, index) => {
    if (index > 0) run(writer, texts[index - 1] ?? '', enter, Infinity);
    writer.dispatch(writer.state.tr.insertText(text));
  });
  return [open(origin, 1n), open(origin, 2n)];
}

const run = (device: Device, text: string, command: Command, offset = 0): void => {
  expect(device.run(idOf(device, text), offset, command)).toBe(true);
};
const type = (device: Device, text: string, more: string, offset = Infinity): void => {
  device.type(idOf(device, text), offset, more);
};

/** Where the block whose text starts with `text` stands. */
const rangeOf = ({ state }: Device, text: string): [number, number] => rangeIn(state.doc, text);

function rangeIn(doc: Node, text: string): [number, number] {
  const found = findBlock(doc, idIn(doc, text));
  if (found === null) throw new Error(`no "${text}"`);
  return [found.pos, found.pos + found.node.nodeSize];
}

/** The sketch, once both devices have it: on screen and in Loro. */
function both(a: Device, b: Device): string {
  sync(a, b);
  for (const { state, stored } of [a, b].map((device) => ({
    state: device.state,
    stored: device.stored(),
  })))
    expect(state.doc.toJSON()).toEqual(stored.toJSON());
  expect(shown(b.state.doc)).toBe(shown(a.state.doc));
  return shown(a.state.doc);
}

describe('at the same time', () => {
  it('M00-11l one moves a block past another, which the other moves elsewhere: both go where they should', () => {
    const [a, b] = devices('one', 'two', 'three');
    // Later by Loro's clock than what the other does, which decides between two moves of one block.
    for (const text of [' a', ' b', ' c']) type(a, 'two', text);
    run(a, 'two', moveUp);
    run(b, 'one', moveDown);
    run(b, 'one', moveDown);
    expect(both(a, b)).toBe('two a b c, three, one');
  });

  it('M00-11l a block that one takes away and the other puts something under is there until both are done', () => {
    const [a, b] = devices('one', 'two', 'three');
    run(a, 'two', indent);
    b.dispatch(b.state.tr.delete(...rangeOf(b, 'one')));
    expect(both(a, b)).toBe('(two), three');
    // Whoever works under it makes it theirs, and it stays when that is gone.
    run(a, 'three', indent);
    run(a, 'three', outdent);
    run(a, 'two', outdent);
    expect(both(a, b)).toBe(', two, three');
  });

  it('M00-11l what the other types right beside the caret or a selection does not move them', () => {
    const [a, b] = devices('one', 'two');
    const id = idOf(a, 'two');
    const offsets = (): number[] => {
      const { $from, $to } = a.state.selection;
      return [$from.parentOffset, $to.parentOffset];
    };
    for (const offset of [0, 3]) {
      a.caret(id, offset);
      b.type(id, offset, '!');
      sync(a, b);
      expect(offsets()).toEqual([offset, offset]);
    }
    expect(shown(a.state.doc)).toBe('one, !tw!o');
    const { from } = a.state.selection;
    a.apply(a.state.tr.setSelection(TextSelection.create(a.state.doc, from - 2, from)));
    b.type(id, 3, '?');
    b.type(id, 1, '?');
    sync(a, b);
    expect(shown(a.state.doc)).toBe('one, !?tw?!o');
    expect(offsets()).toEqual([2, 4]);
  });

  it('M00-11l both indent the same block: it is there once', () => {
    const [a, b] = devices('one', 'two');
    run(a, 'two', indent);
    run(b, 'two', indent);
    expect(both(a, b)).toBe('one(two)');
  });

  it('M00-11l one indents or moves a block, the other types into it: the words go along', () => {
    const [a, b] = devices('one', 'two', 'three');
    run(a, 'two', indent);
    type(b, 'two', ' typed');
    expect(both(a, b)).toBe('one(two typed), three');
    run(a, 'three', moveUp);
    type(b, 'three', ' typed');
    expect(both(a, b)).toBe('three typed, one(two typed)');
    run(a, 'two', outdent);
    type(b, 'two', ' on', 3);
    expect(both(a, b)).toBe('three typed, one, two on typed');
  });

  it('M00-11l each puts a block under the other’s: both are there', () => {
    const [a, b] = devices('one', 'two', 'three');
    run(a, 'two', indent);
    run(b, 'one', moveDown);
    run(b, 'one', indent);
    expect(shown(b.state.doc)).toBe('two(one), three');
    expect(['one(two), three', 'two(one), three']).toContain(both(a, b));
  });

  it('M00-11l one joins a block to the one above, the other types into it: its words stay as a block', () => {
    const [a, b] = devices('one', 'two', 'three');
    run(a, 'two', joinBackward);
    type(b, 'two', ' typed');
    expect(both(a, b)).toBe('onetwo,  typed, three');
    // Whoever takes it up has a block like any other, also when it is empty again.
    a.caret(idOf(a, ' typed'), 0);
    const { from } = a.state.selection;
    a.dispatch(a.state.tr.delete(from, from + ' typed'.length));
    expect(both(a, b)).toBe('onetwo, , three');
  });

  it('M00-11l one joins a block, the other puts blocks under it: they stay, under an empty block', () => {
    const [a, b] = devices('one', 'two', 'three');
    run(a, 'one', joinForward, Infinity);
    run(b, 'three', indent);
    expect(both(a, b)).toBe('onetwo, (three)');
  });

  it('M00-11l records a limit: both split or both join the same block, and its text is there twice', () => {
    const [a, b] = devices('one', 'two');
    for (const device of [a, b]) run(device, 'two', joinBackward);
    expect(both(a, b)).toBe('onetwotwo');
    const [c, d] = devices('one two');
    for (const device of [c, d]) run(device, 'one two', enter, 4);
    expect(both(c, d)).toBe('one , one , two');
  });

  it('M00-11l records a limit: what both take out of a block and both bring back is there twice', () => {
    const [a, b] = devices('one', 'two', 'three');
    run(a, 'two', joinBackward);
    b.dispatch(b.state.tr.delete(...rangeOf(b, 'two')));
    expect(both(a, b)).toBe('onetwo, three');
    b.history.undo();
    expect(both(a, b)).toBe('onetwo, two, three');
    const [c, d] = devices('one', 'two');
    for (const device of [c, d]) device.dispatch(device.state.tr.delete(...rangeOf(device, 'two')));
    expect(both(c, d)).toBe('one');
    for (const device of [c, d]) device.history.undo();
    expect(both(c, d)).toBe('one, twotwo');
  });

  it('M00-11l both start an empty sketch: a block each', () => {
    const [a, b] = devices();
    expect(shown(a.state.doc)).toBe('');
    a.dispatch(a.state.tr.insertText('mine'));
    b.dispatch(b.state.tr.insertText('yours'));
    expect(['mine, yours', 'yours, mine']).toContain(both(a, b));
  });
});

describe('undo', () => {
  it('M00-11l of a new block leaves what another device typed into it', () => {
    const [a, b] = devices('one');
    run(a, 'one', enter, 3);
    a.dispatch(a.state.tr.insertText('mine'));
    sync(a, b);
    type(b, 'mine', ' and yours');
    sync(a, b);
    a.history.undo();
    a.history.undo();
    expect(both(a, b)).toBe('one,  and yours');
    a.history.redo();
    a.history.redo();
    expect(both(a, b)).toBe('one, mine and yours');
  });

  it('M00-11l of a new block takes it away as soon as no block of another device is in it', () => {
    const [a, b] = devices('one', 'two');
    run(a, 'two', enter);
    sync(a, b);
    run(b, 'two', indent);
    expect(both(a, b)).toBe('one, (two)');
    a.history.undo();
    expect(both(a, b)).toBe('one, (two)');
    b.history.undo();
    expect(both(a, b)).toBe('one, two');
  });

  it('M00-11l of a move puts the block back, with the children it got elsewhere in the meantime', () => {
    const [a, b] = devices('one', 'two', 'three');
    run(a, 'two', indent);
    sync(a, b);
    run(b, 'two', enter, 3);
    b.dispatch(b.state.tr.insertText('child'));
    run(b, 'child', indent);
    sync(a, b);
    a.history.undo();
    expect(both(a, b)).toBe('one, two(child), three');
  });
});

describe('content', () => {
  it('M00-11l opening a sketch and a change from elsewhere write nothing to Loro', () => {
    const [a, b] = devices('one', 'two');
    const before = a.doc.version().toJSON().get('1');
    type(b, 'one', ' more');
    run(b, 'two', indent);
    sync(a, b);
    expect(a.doc.version().toJSON().get('1')).toBe(before);
    expect(before).toBeUndefined();
  });

  it('M00-11l what a newer version wrote survives editing around it', () => {
    const [a, b] = devices('one', 'two');
    const [one] = b.sketch.tree.roots();
    one?.data.set('type', 'theorem');
    one?.data.set('colour', 'red');
    b.doc.configDefaultTextStyle({ expand: 'none' });
    (one?.data.get('text') as LoroText).mark({ start: 0, end: 3 }, 'glow', 'on');
    b.doc.commit();
    sync(a, b);
    expect(a.state.doc.firstChild?.attrs['type']).toBe('thought');
    type(a, 'one', 'x', 1);
    run(a, 'two', moveUp);
    run(a, 'two', enter, 3);
    const stored = a.sketch.tree.roots().map(({ data }) => data.toJSON() as object);
    expect(stored).toContainEqual(
      expect.objectContaining({ type: 'theorem', colour: 'red', text: 'oxne' }),
    );
    a.dispatch(
      a.state.tr.setNodeAttribute(
        findBlock(a.state.doc, idOf(a, 'oxne'))?.pos ?? -1,
        'type',
        'claim',
      ),
    );
    expect(both(a, b)).toBe('two, , oxne');
    expect(b.state.doc.lastChild?.attrs['type']).toBe('claim');
  });

  it('M00-11l blocks with the same or no ID get one each, the same on every device, and stay editable', () => {
    const [a, b] = devices('one', 'two', 'three');
    for (const { data } of b.sketch.tree.roots().slice(1))
      data.set('id', b.sketch.tree.roots()[0]?.data.get('id') ?? '');
    b.sketch.tree.roots()[2]?.data.set('id', 7);
    b.doc.commit();
    sync(a, b);
    const ids = a.state.doc.children.map(({ attrs }) => String(attrs['id']));
    expect(new Set(ids).size).toBe(3);
    expect(b.state.doc.children.map(({ attrs }) => String(attrs['id']))).toEqual(ids);
    const stored = (): unknown[] => a.sketch.tree.getNodes().map(({ data }) => data.get('id'));
    expect(new Set(stored()).size).toBe(2);
    type(a, 'two', ' more');
    run(a, 'three', moveUp);
    // Written with the next change, or the first of two blocks would keep the ID, whichever it is.
    expect(new Set(stored())).toEqual(new Set(ids));
    expect(both(a, b)).toBe('one, three, two more');
    expect(ids).toEqual(['one', 'two', 'three'].map((text) => idOf(b, text)));
    // No step of the author's: undo leaves the IDs alone.
    for (let step = 0; step < 3; step += 1) a.history.undo();
    expect(both(a, b)).toBe('one, two, three');
    expect(new Set(stored())).toEqual(new Set(ids));
  });

  it('M00-11l a block that takes the ID of the author’s does not get their caret, nor their next letters', () => {
    const [a, b] = devices('one', 'two');
    b.sketch.tree.roots()[0]?.data.set('id', 'none');
    b.doc.commit();
    sync(a, b);
    // Also an ID that was made up on screen and is not in Loro yet.
    for (const [text, letters] of [
      ['one', ' mine'],
      ['two', ' and'],
    ] as const) {
      const id = idOf(a, text);
      a.caret(id, Infinity);
      const intruder = b.sketch.tree.createNode(undefined, 0);
      intruder.data.set('id', id);
      intruder.data.setContainer('text', new LoroText()).insert(0, 'intruder');
      b.doc.commit();
      sync(a, b);
      a.dispatch(a.state.tr.insertText(letters));
      expect(idOf(a, text)).toBe(id);
    }
    expect(both(a, b)).toBe('intruder, intruder, one mine, two and');
  });

  it('M00-11l of two blocks with the same ID the one on screen keeps it, not the one taken away', () => {
    const [a, b] = devices('one', 'two');
    const id = idOf(a, 'two');
    run(a, 'two', joinBackward);
    sync(a, b);
    const other = b.sketch.tree.createNode();
    other.data.set('id', id);
    other.data.setContainer('text', new LoroText()).insert(0, 'three');
    b.doc.commit();
    const c = open(b.doc, 3n);
    expect(idOf(c, 'three')).toBe(id);
    type(c, 'three', ' more');
    expect(both(b, c)).toBe('onetwo, three more');
  });

  it('M00-11l a peer that takes every ID made up for a block only makes it get another one', () => {
    const [a, b] = devices('one');
    b.sketch.tree.createNode().data.set('id', 'none');
    b.doc.commit();
    const offered = new Set<string>();
    for (let round = 0; round < 20; round += 1) {
      const fresh = open(b.doc, 3n);
      const last = fresh.state.doc.lastChild?.attrs['id'] as string;
      expect(offered).not.toContain(last);
      offered.add(last);
      b.sketch.tree.createNode(undefined, 0).data.set('id', last);
      b.doc.commit();
    }
    sync(a, b);
    expect(new Set(a.state.doc.children.map(({ attrs }) => attrs['id'] as string)).size).toBe(22);
  });

  it('M00-11l a text elsewhere in a block’s data is not taken for the text of another block', () => {
    const [a, b] = devices('one', 'two', 'three');
    const [, two, three] = b.sketch.tree.roots();
    const forged = three?.data.setContainer(two?.id ?? '', new LoroMap());
    const text = forged?.setContainer('text', new LoroText());
    text?.insert(0, 'x'.repeat(1000));
    b.doc.commit();
    for (const at of [0, 1, 900]) {
      text?.insert(at, 'not ');
      b.doc.commit();
      expect(both(a, b)).toBe('one, two, three');
      text?.delete(at, 4);
      b.doc.commit();
      expect(both(a, b)).toBe('one, two, three');
    }
  });

  it('M00-11l a copy pasted in front of its original is the new block', () => {
    const [a, b] = devices('one', 'two');
    const id = idOf(a, 'two');
    a.dispatch(a.state.tr.insert(0, a.state.doc.child(1)));
    type(b, 'two', ' of b');
    expect(both(a, b)).toBe('two, one, two of b');
    expect(idOf(a, 'two of b')).toBe(id);
    // Many at once, with blocks in them.
    run(a, 'two of b', indent);
    a.dispatch(
      a.state.tr.insert(
        0,
        Array.from({ length: 60 }, () => a.state.doc.child(1)),
      ),
    );
    expect(a.state.doc.lastChild && idIn(a.state.doc.lastChild, 'two of b')).toBe(id);
    expect(both(a, b).endsWith(', two, one(two of b)')).toBe(true);
  });

  it('M00-11l a node without a text, or with something else there, neither breaks nor loses the sketch', () => {
    const [a, b] = devices('one', 'two');
    const strange = b.sketch.tree.createNode();
    strange.data.set('text', 7);
    b.sketch.tree.createNode();
    b.doc.commit();
    expect(both(a, b)).toBe('one, two, , ');
    type(a, 'two', ' more');
    expect(both(a, b)).toBe('one, two more, , ');
  });

  it('M00-11l a block whose words are no Loro text, as another program leaves it, can be edited and taken away', () => {
    const [a, b] = devices('one', 'two', 'three', 'four');
    const [, two, three, four] = b.sketch.tree.roots();
    two?.data.set('text', 'words');
    three?.data.set('text', 'more');
    four?.data.delete('text');
    b.doc.commit();
    expect(both(a, b)).toBe('one, words, more, ');
    type(a, 'words', ' typed');
    a.type(String(a.state.doc.lastChild?.attrs['id']), 0, 'four');
    run(a, 'more', joinBackward);
    expect(both(a, b)).toBe('one, words typedmore, four');
  });

  it('M00-11l what a newer version keeps in place of a text can be moved, but not typed over or taken away', () => {
    const [a, b] = devices('one', 'two', 'three');
    const map = b.sketch.tree.roots()[1]?.data.setContainer('text', new LoroMap());
    map?.set('rich', 'newer words');
    b.doc.commit();
    expect(both(a, b)).toBe('one, , three');
    const newer = String(a.state.doc.child(1).attrs['id']);
    a.type(newer, 0, 'x');
    a.run(newer, 0, joinBackward);
    a.run(newer, 0, joinForward);
    run(a, 'three', joinBackward);
    run(a, 'one', joinForward, 3);
    a.dispatch(a.state.tr.delete(0, a.state.doc.content.size));
    expect(both(a, b)).toBe('one, , three');
    a.run(newer, 0, moveUp);
    type(a, 'one', ' more');
    expect(both(a, b)).toBe(', one more, three');
    expect(a.sketch.tree.toJSON()).toMatchObject([
      { meta: { text: { rich: 'newer words' } } },
      { meta: { text: 'one more' } },
      { meta: { text: 'three' } },
    ]);
  });

  it('M00-11l a block of a newer kind stays what it is when it is cut and pasted', () => {
    const [a, b] = devices('one', 'two');
    b.sketch.tree.roots()[1]?.data.set('type', 'theorem');
    b.sketch.tree.roots()[1]?.data.set('checked', 'partly');
    b.doc.commit();
    sync(a, b);
    const block = a.state.doc.child(1);
    a.dispatch(a.state.tr.delete(...rangeOf(a, 'two')));
    a.dispatch(a.state.tr.insert(0, block));
    expect(both(a, b)).toBe('two, one');
    expect(a.sketch.tree.roots()[0]?.data.toJSON()).toMatchObject({
      type: 'theorem',
      checked: 'partly',
    });
  });

  it('M00-11l records a limit: marks of a newer version are gone from what Enter moves to a new block', () => {
    const [a, b] = devices('one two');
    b.doc.configTextStyle({ cite: { expand: 'none' } });
    const text = b.sketch.tree.roots()[0]?.data.get('text') as LoroText;
    text.mark({ start: 0, end: 7 }, 'cite', 'src-1');
    b.doc.commit();
    sync(a, b);
    run(a, 'one two', enter, 4);
    expect(both(a, b)).toBe('one , two');
    const deltas = a.sketch.tree
      .roots()
      .map(({ data }) => (data.get('text') as LoroText).toDelta());
    expect(deltas).toEqual([
      [{ insert: 'one ' }],
      [{ insert: 'two', attributes: { cite: 'src-1' } }],
    ]);
  });

  it('M00-11l half a character, as a program may paste it, is stored as a sign that one is missing', () => {
    const [a, b] = devices('one', 'two');
    type(a, 'one', ' \ud83d');
    type(a, 'two', '\ude00 more');
    expect(shown(a.stored())).toBe('one \ufffd, two\ufffd more');
    // The other half arrives, and the author goes on in front of it and behind it.
    type(a, 'one', '\ude00');
    type(a, 'one', '!');
    type(a, 'one', 'n', 1);
    expect(shown(a.stored())).toBe('onne 😀!, two\ufffd more');
    type(b, 'two', 'x', 0);
    sync(a, b);
    run(a, 'xtwo', joinBackward);
    sync(a, b);
    for (const doc of [a.stored(), b.stored(), b.state.doc])
      expect(shown(doc)).toBe('onne 😀!xtwo\ufffd more');
  });

  it('M00-11l a command that cannot be stored leaves nothing of itself in Loro', () => {
    const [a] = devices('one', 'two', 'three');
    (a.sketch.tree.roots()[2]?.data.get('text') as LoroText).insert(0, 'Stray ');
    const tr = a.state.tr.delete(...rangeOf(a, 'two'));
    tr.insertText('!', rangeIn(tr.doc, 'three')[0] + 2);
    expect(() => {
      a.dispatch(tr);
    }).toThrow('does not say');
    expect(shown(a.stored())).toBe('one, two, Stray three');
    // Nor do blocks without an ID, which the plugin for them never lets through.
    expect(() => {
      writeSketch(a.sketch, [a.state.tr.insert(0, schema.node('item', null, schema.node('line')))]);
    }).toThrow('no ID');
    expect(shown(a.stored())).toBe('one, two, Stray three');
  });

  it('M00-11l however many blocks are pasted, each is stored, also those that have another’s ID', () => {
    const [a, b] = devices('one', 'two');
    const item = (id: string, index: number): Node =>
      schema.node('item', { id }, schema.node('line', null, schema.text(`${String(index)}.`)));
    const many = Array.from({ length: 510 }, (_, index) => item('', index));
    a.caret(idOf(a, 'two'), 2);
    a.dispatch(a.state.tr.insert(0, many));
    expect(a.state.selection.$from.parent.textContent).toBe('two');
    const copies = Array.from({ length: 60 }, (_, index) => a.state.doc.child(index));
    a.dispatch(a.state.tr.insert(a.state.doc.content.size, copies));
    run(b, 'one', enter);
    const text = both(a, b);
    expect(text.split(', ')).toHaveLength(573);
    expect(a.state.doc.childCount).toBe(573);
    a.history.undo();
    a.history.undo();
    expect(both(a, b)).toBe(', one, two');
  });

  it('M00-11l blocks nested deeper than anyone writes stand side by side, and can be edited there', () => {
    const origin = new LoroDoc();
    let node = origin.getTree(SKETCH).createNode();
    for (let depth = 1; depth < 800; depth += 1) {
      node.data.setContainer('text', new LoroText()).insert(0, `${String(depth)}.`);
      node = node.createNode();
    }
    origin.commit();
    const [a, b] = [open(origin, 1n), open(origin, 2n)];
    let [blocks, deepest] = [0, 0];
    a.state.doc.descendants((block, pos) => {
      if (block.type.name !== 'item') return;
      blocks += 1;
      deepest = Math.max(deepest, a.state.doc.resolve(pos).depth + 1);
    });
    expect(blocks).toBe(800);
    expect(deepest).toBe(MAX_DEPTH);
    type(a, '790.', ' typed');
    run(a, '791.', enter, Infinity);
    type(b, '791.', ' typed', 5);
    const text = both(a, b);
    for (const said of ['790. typed', '791. typed']) expect(text).toContain(said);
  });

  it('M00-11l a block taken out and put back later is the same one for Loro', () => {
    const [a, b] = devices('one', 'two');
    const block = a.state.doc.lastChild;
    const [from, to] = [
      a.state.doc.content.size - (block?.nodeSize ?? 0),
      a.state.doc.content.size,
    ];
    a.dispatch(a.state.tr.delete(from, to));
    // What arrives in between makes the editor read the tree again.
    run(b, 'one', enter);
    expect(both(a, b)).toBe(', one');
    if (block) a.dispatch(a.state.tr.insert(a.state.doc.content.size, block));
    expect(both(a, b)).toBe(', one, two');
    expect(a.sketch.tree.getNodes()).toHaveLength(3);
  });

  it('M00-11l a character outside the BMP replaced by one that shares half of it is stored whole', () => {
    const [a, b] = devices('😀');
    // The first shares the front half, the second the back half with the one before.
    for (const text of ['😁', '🨁']) {
      const line = schema.node('line', null, schema.text(text));
      const block = schema.node('item', a.state.doc.firstChild?.attrs, line);
      a.dispatch(a.state.tr.replaceWith(0, a.state.doc.content.size, block));
      expect(both(a, b)).toBe(text);
    }
  });

  it('M00-11l keeps no transaction once it is written', () => {
    const [a] = devices('one');
    for (const text of ['x', 'y', 'z']) type(a, 'one', text);
    expect(sketchKey.getState(a.state)?.pending).toMatchObject({
      isWritten: true,
      earlier: undefined,
    });
  });

  it('M00-11l letters nobody touched stay the same for Loro through indenting, splitting and joining', () => {
    const [a] = devices('one', 'two three');
    const block = a.doc.getTree(SKETCH).roots()[1];
    const cursor = (block?.data.get('text') as LoroText).getCursor(4);
    run(a, 'two', indent);
    run(a, 'two', enter, 4);
    type(a, 'three', 'th', 0);
    expect(shown(a.state.doc)).toBe('one(two , ththree)');
    const found = cursor && a.doc.getCursorPos(cursor);
    expect(found).toMatchObject({ offset: 2 });
    expect(found?.update).toBeUndefined();
  });
});

describe('the caret', () => {
  const place = ({ state }: Device): string => {
    const { $from } = state.selection;
    return `${$from.parent.textContent.slice(0, $from.parentOffset)}|${$from.parent.textContent.slice($from.parentOffset)}`;
  };

  it('M00-11l stays at its letter when another device types in front of it and moves its block', () => {
    const [a, b] = devices('one', 'two', 'three');
    a.caret(idOf(a, 'two'), 2);
    type(b, 'two', '😀 ', 0);
    type(b, 'one', ' more');
    run(b, '😀 two', indent);
    run(b, 'three', moveUp);
    sync(a, b);
    expect(shown(a.state.doc)).toBe('three, one more(😀 two)');
    expect(place(a)).toBe('😀 tw|o');
  });

  it('M00-11l stays there, too, when another device has been at work on the whole sketch', () => {
    const texts = Array.from({ length: 25 }, (_, index) => `block ${String(index)}.`);
    const [a, b] = devices(...texts);
    a.caret(idOf(a, 'block 12.'), 3);
    for (const text of texts) type(b, text, 'my ', 0);
    sync(a, b);
    expect(place(a)).toBe('my blo|ck 12.');
    expect(both(a, b)).toBe(texts.map((text) => `my ${text}`).join(', '));
  });

  it('M00-11l goes to the end of the block above when another device takes its block away', () => {
    const [a, b] = devices('one', 'two', 'three');
    a.caret(idOf(a, 'two'), 2);
    run(b, 'two', joinBackward);
    sync(a, b);
    expect(shown(a.state.doc)).toBe('onetwo, three');
    expect(place(a)).toBe('onetwo|');
  });
});
