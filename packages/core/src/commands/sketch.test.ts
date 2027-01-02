import { LoroText } from 'loro-crdt';
import type { Environment } from '../environment.ts';
import { CommandLayer } from './command-layer.ts';
import { afterEach, describe, expect, it } from 'vitest';
import type { Block, BlockRef } from '../document/sketch.ts';
import { sketchTree } from '../document/trees.ts';
import { MAX_DEPTH } from '../schema/block.ts';
import { type Device, exchange, must } from '../testing/outline-script.ts';
import { allBlocks, sketchesOf, writeWord } from '../testing/sketch-script.ts';
import {
  data,
  foreign,
  freeDevices,
  shown,
  sketchOf,
  start,
  treeNode,
  words,
  write,
  failed,
  refused,
} from '../testing/sketches.ts';
import {
  editBlockText,
  indentBlocks,
  insertBlock,
  joinBlocks,
  moveBlocks,
  outdentBlocks,
  removeBlocks,
  setBlocks,
  splitBlock,
} from './index.ts';

afterEach(freeDevices);

/** A block as it is now. */
const now = (at: Device, { id }: BlockRef): Block => {
  const found = allBlocks(sketchesOf(at)).find((block) => block.id === id);
  if (found === undefined) throw new Error('it is not shown');
  return found;
};
const textIn = (at: Device, block: BlockRef): LoroText => data(at, block).get('text') as LoroText;

describe('new blocks', () => {
  it('M01-02a come with type and words, and are one step', () => {
    const { a, one, inOne } = start();
    const place = { parent: inOne, index: 0 };
    const made = must(a.run(insertBlock, { place, type: 'claim', text: 'Kant irrt' }));
    expect(now(a, made)).toMatchObject({ type: 'claim', text: [{ text: 'Kant irrt' }] });
    must(a.run(insertBlock, { place: { parent: made.node, index: null } }));
    expect(shown(a, one)).toBe('Kant irrt()');
    expect(a.undo()).toEqual({ kind: 'undone', command: 'sketch.insertBlock' });
    a.undo();
    expect(shown(a, one)).toBe('');
    a.redo();
    expect(shown(a, one)).toBe('Kant irrt');
  });

  it('M01-02a find the sketch of a section, and make it where another program has lost it', () => {
    const { a, one, two } = start();
    const add = (section: typeof one | null, text: string) =>
      a.run(insertBlock, { place: { parent: { section }, index: null }, text });
    must(add(one, 'x'));
    must(add(one, 'y'));
    must(add(null, 'anywhere'));
    expect([shown(a, one), shown(a, null)]).toEqual(['x, y', 'anywhere']);
    sketchTree(a.doc).delete(sketchOf(a, two).node ?? '0@0');
    expect(sketchOf(a, two).node).toBeNull();
    must(add(two, 'z'));
    expect(shown(a, two)).toBe('z');
    a.undo();
    expect(sketchOf(a, two).node).not.toBeNull();
    const none = 'sec-00000000';
    expect(refused(a, () => add(none, 'z'))).toEqual(failed({ code: 'no-such-section', id: none }));
  });
});

describe('the ID of a new block', () => {
  it('M01-02a is one that no block of the project has, those of before included', () => {
    const { a, inOne } = start();
    const place = { parent: inOne, index: null };
    // Randomness that gives the same again for every block, until that is refused.
    const again = () => {
      let calls = 0;
      return (length: number) => new Uint8Array(length).fill(calls++ + 1);
    };
    let randomBytes = again();
    const environment: Environment = {
      ...a.environment,
      randomBytes: (length) => randomBytes(length),
    };
    const ids = [];
    for (const layer of [0, 1].map(() => new CommandLayer(a.doc, environment))) {
      for (let count = 0; count < 3; count++) {
        randomBytes = again();
        ids.push(must(layer.run(insertBlock, { place })).id);
      }
      layer.free();
    }
    expect(new Set(ids).size).toBe(6);
  });
});

describe('writing in a block', () => {
  it('M01-02a goes on as one step, and is refused where the block says something else', () => {
    const { a, one, inOne } = start();
    const [x] = write(a, inOne, 'x') as [BlockRef];
    a.reopen();
    const type = (at: number, insert: string, remove = '') =>
      a.layer.run(editBlockText, { block: x, edit: { at, remove, insert } }, { typing: {} });
    must(type(1, 'y'));
    must(type(2, 'z'));
    expect(shown(a, one)).toBe('xyz');
    expect(refused(a, () => type(0, 'c', 'b'))).toEqual(failed({ code: 'outdated' }));
    expect(a.undo()).toEqual({ kind: 'undone', command: 'sketch.editText' });
    expect(shown(a, one)).toBe('x');
    expect(a.undo()).toEqual({ kind: 'nothing' });
  });

  it('M01-02a leaves what another program put in place of the text until something is written', () => {
    const { a, inOne } = start();
    const locked = { id: 'blk-00000001', node: foreign(a, inOne, { text: 7 }).id } as const;
    const plain = { id: 'blk-00000002', node: foreign(a, inOne, { text: 'plain' }).id } as const;
    a.commit('sys:foreign');
    const edit = { at: 0, remove: 'x', insert: 'y' };
    const run = (block: BlockRef) => refused(a, () => a.layer.run(editBlockText, { block, edit }));
    expect(run(locked)).toEqual(failed({ code: 'locked', id: locked.id }));
    expect(run(plain)).toEqual(failed({ code: 'outdated' }));
    expect(data(a, plain).get('text')).toBe('plain');
  });
});

/** One block with every kind of formatting, one that this version does not know included. */
function formatted(at: Device, block: BlockRef): void {
  const text = textIn(at, block);
  text.mark({ start: 0, end: 7 }, 'bold', true);
  text.mark({ start: 4, end: 12 }, 'link', 'https://example.org');
  text.mark({ start: 9, end: 14 }, 'glow', { strength: 3 });
  at.commit('sys:format');
}

describe('SKZ-01 splitting', () => {
  it('M01-02a puts the words before the caret into a new block above, with their formatting', () => {
    const { a, one, inOne } = start();
    const [x] = write(a, inOne, 'one two three four', 'end') as [BlockRef];
    write(a, x.node, 'inner');
    formatted(a, x);
    must(a.run(setBlocks, { blocks: [x], changes: { type: 'todo', checked: true } }));
    const before = now(a, x);
    const above = must(a.run(splitBlock, { block: x, before: 'one two th' }));
    expect(shown(a, one)).toBe('one two th, ree four(inner), end');
    expect(now(a, above)).toMatchObject({ type: 'todo', checked: true, collapsed: false });
    const link = 'https://example.org';
    expect(now(a, above).text).toEqual([
      { text: 'one ', marks: { bold: true }, unknown: {} },
      { text: 'two', marks: { bold: true, link }, unknown: {} },
      { text: ' t', marks: { link }, unknown: {} },
      { text: 'h', marks: { link }, unknown: { glow: { strength: 3 } } },
    ]);
    expect(now(a, x).text).toEqual([
      { text: 're', marks: { link }, unknown: { glow: { strength: 3 } } },
      { text: 'e ', marks: {}, unknown: { glow: { strength: 3 } } },
      { text: 'four', marks: {}, unknown: {} },
    ]);
    const after = now(a, x);
    expect(a.undo()).toEqual({ kind: 'undone', command: 'sketch.splitBlock' });
    expect(shown(a, one)).toBe('one two three four(inner), end');
    expect(now(a, x)).toEqual(before);
    a.redo();
    expect(now(a, x)).toEqual(after);
  });

  it('M01-02a works at both ends, and never in the middle of a character', () => {
    const { a, one, inOne } = start();
    const [x] = write(a, inOne, 'a😀b') as [BlockRef];
    must(a.run(splitBlock, { block: x, before: '' }));
    expect(shown(a, one)).toBe(', a😀b');
    must(a.run(splitBlock, { block: x, before: 'a😀b' }));
    expect(shown(a, one)).toBe(', a😀b, ');
    a.undo();
    // Other words, and half a character.
    for (const before of ['b', 'a😀b.']) {
      expect(refused(a, () => a.run(splitBlock, { block: x, before }))).toEqual(
        failed({ code: 'outdated' }),
      );
    }
    expect(
      refused(a, () => a.run(splitBlock, { block: x, before: 'a😀'.slice(0, 2) })),
    ).toMatchObject({ error: { code: 'invalid-arguments' } });
  });

  it('M01-02a is refused where another device has typed in front of the caret, not done elsewhere', () => {
    const { a, b, inOne } = start();
    const [x] = write(a, inOne, 'one two') as [BlockRef];
    exchange(a, b);
    must(b.run(editBlockText, { block: x, edit: { at: 0, remove: '', insert: 'very ' } }));
    exchange(a, b);
    expect(refused(a, () => a.run(splitBlock, { block: x, before: 'one ' }))).toEqual(
      failed({ code: 'outdated' }),
    );
  });

  it('M01-02a keeps the block with the caret in sight, also one that another device had taken away', () => {
    const { a, b, one, inOne } = start();
    const [x, y, z] = write(a, inOne, 'x', 'y', 'z') as [BlockRef, BlockRef, BlockRef];
    exchange(a, b);
    must(a.run(removeBlocks, { blocks: [x, y] }));
    writeWord(b, x, 'late');
    writeWord(b, y, 'late');
    exchange(a, b);
    expect(shown(a, one)).toBe(' late,  late, z');
    // Enter at the end of the one, and the last letter of the other is deleted.
    must(a.run(splitBlock, { block: x, before: ' late' }));
    must(a.run(editBlockText, { block: y, edit: { at: 0, remove: ' late', insert: '' } }));
    expect(shown(a, one)).toBe(' late, , , z');
    a.undo();
    a.undo();
    expect(shown(a, one)).toBe(' late,  late, z');
    // And one that is gone on this device too stays in its place.
    must(a.run(removeBlocks, { blocks: [z] }));
    const made = must(a.run(splitBlock, { block: z, before: '' }));
    expect(sketchOf(a, one).blocks.map(({ id }) => id)).toEqual([x.id, y.id, made.id, z.id]);
  });

  it('M01-02a keeps what another device types at the end of the block meanwhile', () => {
    const { a, b, one, inOne } = start();
    const [x] = write(a, inOne, 'one two') as [BlockRef];
    exchange(a, b);
    must(a.run(splitBlock, { block: x, before: 'one ' }));
    writeWord(b, x, 'three');
    exchange(a, b);
    for (const at of [a, b]) expect(shown(at, one)).toBe('one , two three');
    a.undo();
    exchange(a, b);
    for (const at of [a, b]) expect(shown(at, one)).toBe('one two three');
  });
});

describe('SKZ-01 joining', () => {
  it('M01-02a shows the block the caret goes to, also when another device has just taken it away', () => {
    const { a, b, one, inOne } = start();
    const [x, y] = write(a, inOne, 'x', '', 'z') as [BlockRef, BlockRef];
    exchange(a, b);
    must(b.run(removeBlocks, { blocks: [x] }));
    exchange(a, b);
    expect(shown(a, one)).toBe(', z');
    must(a.run(joinBlocks, { block: y, into: x }));
    expect(sketchOf(a, one).blocks.map(({ id }) => id)[0]).toBe(x.id);
    a.undo();
    expect(sketchOf(a, one).blocks.map(({ id }) => id)[0]).toBe(y.id);
  });

  it('M01-02a puts the words at the end of the other block, and the blocks in it in its place', () => {
    const { a, one, two, inOne, inTwo } = start();
    const [x, y] = write(a, inOne, 'bold', 'one two three four', 'end') as [BlockRef, BlockRef];
    write(a, y.node, 'c', 'd');
    textIn(a, x).mark({ start: 0, end: 4 }, 'bold', true);
    formatted(a, y);
    const before = [now(a, x), now(a, y)];
    expect(must(a.run(joinBlocks, { block: y, into: x }))).toBe(4);
    expect(shown(a, one)).toBe('boldone two three four, c, d, end');
    const link = 'https://example.org';
    expect(now(a, x).text).toEqual([
      { text: 'boldone ', marks: { bold: true }, unknown: {} },
      { text: 'two', marks: { bold: true, link }, unknown: {} },
      { text: ' t', marks: { link }, unknown: {} },
      { text: 'hre', marks: { link }, unknown: { glow: { strength: 3 } } },
      { text: 'e ', marks: {}, unknown: { glow: { strength: 3 } } },
      { text: 'four', marks: {}, unknown: {} },
    ]);
    expect(a.undo()).toEqual({ kind: 'undone', command: 'sketch.joinBlocks' });
    expect([now(a, x), now(a, y)]).toEqual(before);
    // Words without formatting do not take on that of the words before them.
    const [plain] = write(a, inTwo, ' plain') as [BlockRef];
    must(a.run(joinBlocks, { block: plain, into: x }));
    expect(now(a, x).text).toEqual([
      { text: 'bold', marks: { bold: true }, unknown: {} },
      { text: ' plain', marks: {}, unknown: {} },
    ]);
    expect(shown(a, two)).toBe('');
  });

  it('M01-02a leaves in sight what another device types into the block meanwhile', () => {
    const { a, b, one, inOne } = start();
    const [x, y] = write(a, inOne, 'x', 'y') as [BlockRef, BlockRef];
    exchange(a, b);
    must(a.run(joinBlocks, { block: y, into: x }));
    writeWord(b, y, 'more');
    exchange(a, b);
    for (const at of [a, b]) expect(shown(at, one)).toBe('xy,  more');
  });

  it('M01-02a is refused with the block itself, with one in it, and where words would be lost', () => {
    const { a, inOne } = start();
    const [x, y] = write(a, inOne, 'x', 'y') as [BlockRef, BlockRef];
    const [inner] = write(a, x.node, 'inner') as [BlockRef];
    const join = (block: BlockRef, into: BlockRef) =>
      refused(a, () => a.run(joinBlocks, { block, into }));
    for (const into of [x, inner]) {
      expect(join(x, into)).toEqual(failed({ code: 'inside-itself' }));
    }
    const locked = { id: 'blk-00000001', node: foreign(a, inOne, { text: 7 }).id } as const;
    const wild = foreign(a, inOne, { id: 'blk-00000002' });
    words(wild, 'wild');
    for (let index = 0; index < 200; index++) {
      const text = wild.data.get('text') as LoroText;
      text.mark({ start: 0, end: 4 }, `m${String(index)}`, 'x'.repeat(1_000));
    }
    a.commit('sys:foreign');
    expect(join(locked, y)).toEqual(failed({ code: 'locked', id: locked.id }));
    expect(join(y, locked)).toEqual(failed({ code: 'locked', id: locked.id }));
    const many: BlockRef = { id: 'blk-00000002', node: wild.id };
    expect(join(many, y)).toEqual(failed({ code: 'locked', id: many.id }));
    expect(refused(a, () => a.run(splitBlock, { block: many, before: 'w' }))).toEqual(
      failed({ code: 'locked', id: many.id }),
    );
    // Words can still be put behind them.
    must(a.run(joinBlocks, { block: y, into: many }));
    expect(now(a, many).text[0]?.text).toBe('wildy');
  });
});

describe('several blocks at once', () => {
  it('SKZ-08 are changed and taken away in one step', () => {
    const { a, one, inOne } = start();
    const [x, y, z] = write(a, inOne, 'x', 'y', 'z') as [BlockRef, BlockRef, BlockRef];
    const [inner] = write(a, x.node, 'inner') as [BlockRef];
    const changes = { type: 'question' } as const;
    expect(must(a.run(setBlocks, { blocks: [x, y], changes }))).toBe(true);
    expect([x, y, z].map((block) => now(a, block).type)).toEqual([
      ...['question', 'question', 'thought'],
    ]);
    expect(must(a.run(setBlocks, { blocks: [y], changes }))).toBe(false);
    a.undo();
    expect(now(a, x).type).toBe('thought');
    expect(must(a.run(removeBlocks, { blocks: [x, inner, z] }))).toBe(true);
    expect(shown(a, one)).toBe('y');
    a.undo();
    expect(shown(a, one)).toBe('x(inner), y, z');
  });

  it('M01-02a stay as they are if one of them cannot be changed', () => {
    const { a, one, inOne } = start();
    const [x] = write(a, inOne, 'x') as [BlockRef];
    const locked = { id: 'blk-00000001', node: foreign(a, inOne, { text: 7 }).id } as const;
    const gone: BlockRef = { id: 'blk-00000000', node: '7@7' };
    a.commit('sys:foreign');
    expect(refused(a, () => a.run(removeBlocks, { blocks: [x, locked] }))).toEqual(
      failed({ code: 'locked', id: locked.id }),
    );
    const changes = { checked: true };
    expect(refused(a, () => a.run(setBlocks, { blocks: [x, gone], changes }))).toEqual(
      failed({ code: 'no-such-block', node: gone.node }),
    );
    expect(shown(a, one)).toBe('x, ');
  });
});

describe('blocks of other programs', () => {
  it('M01-02a go into no section that is deleted, in whichever of its nodes they stand', () => {
    const { a, two, inOne } = start();
    const other = foreign(a, undefined, { section: two });
    const there = { id: 'blk-00000001', node: foreign(a, other.id, { text: 'there' }).id } as const;
    a.commit('sys:foreign');
    const [x] = write(a, inOne, 'x') as [BlockRef];
    a.trash(two);
    expect(refused(a, () => a.run(joinBlocks, { block: x, into: there }))).toEqual(
      failed({ code: 'not-in-outline', id: two }),
    );
  });

  it('M01-02a at the top of the tree keep their order when one of them is changed', () => {
    const { a } = start();
    const loose = ['k', 'l', 'm'].map((text) => {
      const node = foreign(a, undefined, {});
      words(node, text);
      return node;
    });
    words(foreign(a, loose[0]?.id, {}), 'inner');
    a.commit('sys:foreign');
    expect(shown(a, null)).toBe('k(inner), l, m');
    const [k, l, m] = sketchOf(a, null).blocks as [Block, Block, Block];
    writeWord(a, m, '!');
    expect(shown(a, null)).toBe('k(inner), l, m !');
    must(a.run(indentBlocks, { blocks: [l] }));
    expect(shown(a, null)).toBe('k(inner, l), m !');
    must(a.run(outdentBlocks, { blocks: [...k.children] }));
    expect(shown(a, null)).toBe('k, inner(l), m !');
  });

  it('M01-02a nested too deep are not split, and nothing is written', () => {
    const { a, inOne } = start();
    let parent = inOne;
    for (let level = 0; level < MAX_DEPTH; level++) parent = foreign(a, parent, { text: 'x' }).id;
    const deep: BlockRef = { id: 'blk-00000001', node: foreign(a, parent, { text: 'deep' }).id };
    a.commit('sys:foreign');
    expect(refused(a, () => a.run(splitBlock, { block: deep, before: 'd' }))).toEqual(
      failed({ code: 'too-deep' }),
    );
  });

  it('M01-02a new ones in no section go to no section that is not there', () => {
    const { a } = start();
    const { node } = sketchOf(a, null);
    sketchTree(a.doc).delete(node ?? '0@0');
    const homeless = foreign(a, undefined, { section: 'sec-00000000' });
    words(foreign(a, homeless.id, {}), 'homeless');
    a.commit('sys:foreign');
    must(a.run(insertBlock, { place: { parent: { section: null }, index: null }, text: 'new' }));
    expect(homeless.children()).toHaveLength(1);
    expect(shown(a, null)).toBe('new, homeless');
  });

  it('M01-02a at the top of the tree go among the unsorted ones before they are changed', () => {
    const { a, one } = start();
    const loose = foreign(a, undefined, {});
    words(loose, 'one two');
    const [block] = sketchOf(a, null).blocks as [Block];
    must(a.run(splitBlock, { block, before: 'one ' }));
    expect(shown(a, null)).toBe('one , two');
    expect(treeNode(a, loose.id).parent()?.id).toBe(sketchOf(a, null).node);
    a.undo();
    expect(shown(a, null)).toBe('one two');
    // Its stand-in is its ID now.
    expect(data(a, block).get('id')).toBe(block.id);
    must(a.run(moveBlocks, { blocks: [block], place: { parent: { section: one }, index: 0 } }));
    expect([shown(a, null), shown(a, one)]).toEqual(['', 'one two']);
  });
});
