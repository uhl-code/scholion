import { LoroDoc, LoroMap, LoroText, type LoroTreeNode } from 'loro-crdt';
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_DEPTH } from '../schema/block.ts';
import type { SectionId } from '../schema/section.ts';
import type { TreeNodeId } from '../schema/values.ts';
import { type Device, exchange, must, twoDevices } from '../testing/outline-script.ts';
import {
  allBlocks,
  createBlock,
  moveBlock,
  setType,
  sketchesOf,
  takeAway,
  textOf,
  writeWord,
} from '../testing/sketch-script.ts';
import { readMeta } from './meta.ts';
import { outlineNodes } from './outline-nodes.ts';
import {
  bearBlock,
  blockText,
  placeBlock,
  removeBlock,
  repairBlock,
  showBlock,
  writeBlock,
} from './sketch-changes.ts';
import { blockIds, ensureSketchRoots } from './sketch-nodes.ts';
import { type Block, type BlockRef, readSketch, readSketches, type Sketch } from './sketch.ts';
import { sketchTree } from './trees.ts';

const opened: Device[] = [];
afterEach(() => {
  for (const device of opened.splice(0)) device.free();
});

interface Start {
  readonly a: Device;
  readonly b: Device;
  /** The sections, and the nodes that hold their blocks. */
  readonly one: SectionId;
  readonly two: SectionId;
  readonly inOne: TreeNodeId;
  readonly inTwo: TreeNodeId;
}

function start(): Start {
  const { a, b, ids } = twoDevices(['One', 'Two']);
  opened.push(a, b);
  const [one, two] = ids as [SectionId, SectionId];
  return { a, b, one, two, inOne: nodeOf(a, one), inTwo: nodeOf(a, two) };
}

const sketchOf = (at: Device, section: SectionId | null): Sketch => {
  const sketch = readSketch(at.doc, section);
  if (sketch === undefined) throw new Error('no such section');
  return sketch;
};
function nodeOf(at: Device, section: SectionId | null): TreeNodeId {
  const { node } = sketchOf(at, section);
  if (node === null) throw new Error('a section without a sketch');
  return node;
}
const shape = (blocks: readonly Block[]): string =>
  blocks
    .map((block) => textOf(block) + (block.children.length > 0 ? `(${shape(block.children)})` : ''))
    .join(', ');
const shown = (at: Device, section: SectionId | null): string =>
  shape(sketchOf(at, section).blocks);
const treeNode = (at: Device, node: TreeNodeId): LoroTreeNode => {
  const found = sketchTree(at.doc).getNodeByID(node);
  if (found === undefined) throw new Error('no such node');
  return found;
};
const data = (at: Device, { node }: BlockRef): LoroMap => treeNode(at, node).data;
/** Blocks with these texts, one after the other. */
const write = (at: Device, parent: TreeNodeId, ...texts: string[]): BlockRef[] =>
  texts.map((text) => createBlock(at, { parent, index: Infinity }, text));

describe('the sketches of a project', () => {
  it('M01-01b every section has a node of its own from its birth, and so have the blocks in none', () => {
    const { a, one, two, inOne, inTwo } = start();
    expect(nodeOf(a, null)).toBe(readMeta(a.doc).value.unsortedRootId);
    expect(new Set([inOne, inTwo, nodeOf(a, null)]).size).toBe(3);
    expect(treeNode(a, inOne).data.toJSON()).toEqual({ section: one });
    expect(a.outline.sections.map(({ id, sketch }) => [id, sketch])).toEqual([
      [one, inOne],
      [two, inTwo],
    ]);
    const before = a.doc.opCount();
    ensureSketchRoots(a.doc);
    expect(a.doc.opCount()).toBe(before);
    expect(readSketch(a.doc, 'sec-00000000')).toBeUndefined();

    // Undoing the birth of a section leaves it in the nursery with its node.
    const three = a.create('Three', { parent: null, index: 2 });
    a.undo();
    expect(a.outline.withdrawn.map(({ id }) => id)).toEqual([three]);
    expect(sketchOf(a, three)).toEqual({ node: expect.any(String) as string, blocks: [] });
  });

  it('SKZ-03 a block has a type, a text with its formatting, and the blocks in it', () => {
    const { a, one, inOne } = start();
    const [claim] = write(a, inOne, 'The contract is void') as [BlockRef];
    const [reason] = write(a, claim.node, 'see § 138') as [BlockRef];
    setType(a, claim, 'claim');
    must(writeBlock(a.doc, reason, { type: 'todo', checked: true, collapsed: true }));
    const text = must(blockText(a.doc, claim));
    text.mark({ start: 16, end: 20 }, 'bold', true);
    text.mark({ start: 0, end: 3 }, 'link', 'https://example.org/');
    a.commit('format');
    expect(sketchOf(a, one).blocks).toEqual([
      {
        ...{ ...claim, type: 'claim', checked: false, collapsed: false, unreadable: [] },
        text: [
          { text: 'The', marks: { link: 'https://example.org/' }, unknown: {} },
          { text: ' contract is ', marks: {}, unknown: {} },
          { text: 'void', marks: { bold: true }, unknown: {} },
        ],
        children: [
          {
            ...{ ...reason, type: 'todo', checked: true, collapsed: true, unreadable: [] },
            ...{ text: [{ text: 'see § 138', marks: {}, unknown: {} }], children: [] },
          },
        ],
      },
    ]);
    // What has its default is not stored.
    must(writeBlock(a.doc, reason, { type: 'thought', checked: false }));
    expect(data(a, reason).keys().sort()).toEqual(['checked', 'collapsed', 'id', 'text', 'type']);
    const before = a.doc.opCount();
    expect(must(writeBlock(a.doc, reason, { type: 'thought' }))).toBe(false);
    expect(a.doc.opCount()).toBe(before);
  });

  it('M01-01b a block goes to its place, counted without itself and without hidden ones', () => {
    const { a, one, two, inOne, inTwo } = start();
    const [x, y, z] = write(a, inOne, 'x', 'y', 'z') as [BlockRef, BlockRef, BlockRef];
    takeAway(a, y);
    expect(moveBlock(a, x, { parent: inOne, index: 0 })).toBe(false);
    expect(moveBlock(a, z, { parent: inOne, index: 1 })).toBe(false);
    expect(moveBlock(a, x, { parent: inOne, index: 1 })).toBe(true);
    expect(shown(a, one)).toBe('z, x');
    a.undo();
    expect(shown(a, one)).toBe('x, z');
    moveBlock(a, z, { parent: x.node, index: 0 });
    createBlock(a, { parent: x.node, index: 0 }, 'first');
    createBlock(a, { parent: inOne, index: -3 }, 'top');
    expect(shown(a, one)).toBe('top, x(first, z)');
    // With all in it into another section, where it keeps its ID.
    moveBlock(a, x, { parent: inTwo, index: 0 });
    expect([shown(a, one), shown(a, two)]).toEqual(['top', 'x(first, z)']);
    expect(sketchOf(a, two).blocks[0]?.id).toBe(x.id);
  });

  it('M01-01b what cannot be done is refused, and nothing is written', () => {
    const { a, b, inOne, inTwo } = start();
    const [x] = write(a, inOne, 'x') as [BlockRef];
    const [inner] = write(a, x.node, 'inner') as [BlockRef];
    const before = a.doc.opCount();
    const nowhere: BlockRef = { id: 'blk-00000000', node: '7@7' };
    const missing = { ok: false, error: { code: 'no-such-block', node: '7@7' } };
    const place = { parent: inOne, index: 0 };
    expect(placeBlock(a.doc, x, { parent: inner.node, index: 0 })).toEqual({
      ...{ ok: false, error: { code: 'inside-itself' } },
    });
    expect(placeBlock(a.doc, x, { parent: x.node, index: 0 }).ok).toBe(false);
    for (const result of [
      placeBlock(a.doc, nowhere, place),
      placeBlock(a.doc, x, { parent: '7@7', index: 0 }),
      bearBlock(a.doc, { parent: '7@7', index: 0 }, a.environment, () => false),
      showBlock(a.doc, nowhere),
      removeBlock(a.doc, nowhere),
      writeBlock(a.doc, nowhere, { checked: true }),
      blockText(a.doc, nowhere),
      repairBlock(a.doc, nowhere),
    ]) {
      expect(result).toEqual(missing);
    }
    // The node of a section is no block: it stays where it is and has no text.
    const notABlock: BlockRef = { id: 'blk-00000000', node: inTwo };
    for (const result of [placeBlock(a.doc, notABlock, place), removeBlock(a.doc, notABlock)]) {
      expect(result).toEqual({ ok: false, error: { code: 'no-such-block', node: inTwo } });
    }
    expect(a.doc.opCount()).toBe(before);
    // Nor is one there that another program has deleted.
    exchange(a, b);
    sketchTree(b.doc).delete(x.node);
    b.commit('foreign');
    exchange(a, b);
    expect(placeBlock(a.doc, inner, place).ok).toBe(false);
    expect(allBlocks(sketchesOf(a))).toEqual([]);
  });

  it('M01-01b an ID that is taken is not given again', () => {
    const { a, inOne } = start();
    const tried: string[] = [];
    const block = must(
      bearBlock(a.doc, { parent: inOne, index: 0 }, a.environment, (id) => tried.push(id) < 4),
    );
    expect(new Set(tried).size).toBe(4);
    expect(block.id).toBe(tried[3]);
  });
});

describe('sketches on two devices', () => {
  it('M01-01b a block that one device indents and the other writes into is both', () => {
    const { a, b, one, inOne } = start();
    const [x, y] = write(a, inOne, 'x', 'y') as [BlockRef, BlockRef];
    exchange(a, b);
    moveBlock(a, y, { parent: x.node, index: 0 });
    moveBlock(b, y, { parent: x.node, index: 0 });
    writeWord(b, y, 'more');
    exchange(a, b);
    expect([shown(a, one), shown(b, one)]).toEqual(['x(y more)', 'x(y more)']);
  });

  it('M01-01b what another device types into a block that is taken away comes to light where it was', () => {
    const { a, b, one, inOne } = start();
    const [x, y] = write(a, inOne, 'x', 'y', 'z') as [BlockRef, BlockRef];
    const [inner] = write(a, x.node, 'inner') as [BlockRef];
    exchange(a, b);
    takeAway(a, x);
    takeAway(a, y);
    expect(shown(a, one)).toBe('z');
    writeWord(b, inner, 'new');
    write(b, y.node, 'below');
    exchange(a, b);
    for (const at of [a, b]) expect(shown(at, one)).toBe('( new), (below), z');
    // Undo gives back what was there, and keeps what the other device wrote.
    a.undo();
    a.undo();
    expect(shown(a, one)).toBe('x(inner new), y(below), z');
  });

  it('M01-01b undoing the creation of a block hides it, unless another device wrote into it', () => {
    const { a, b, one, inOne } = start();
    const [x, y] = [write(a, inOne, 'x'), write(a, inOne, 'y')].flat() as [BlockRef, BlockRef];
    exchange(a, b);
    writeWord(b, x, 'theirs');
    a.undo();
    a.undo();
    expect(shown(a, one)).toBe('');
    exchange(a, b);
    for (const at of [a, b]) expect(shown(at, one)).toBe(' theirs');
    a.redo();
    a.redo();
    expect(shown(a, one)).toBe('x theirs, y');
    expect(sketchOf(a, one).blocks.map(({ id }) => id)).toEqual([x.id, y.id]);
  });

  it('M01-01b two blocks that each go into the other at the same time are both there', () => {
    const { a, b, one, inOne } = start();
    const [x, y] = write(a, inOne, 'x', 'y') as [BlockRef, BlockRef];
    exchange(a, b);
    moveBlock(a, x, { parent: y.node, index: 0 });
    moveBlock(b, y, { parent: x.node, index: 0 });
    exchange(a, b);
    expect(shown(a, one)).toBe(shown(b, one));
    expect(['x(y)', 'y(x)']).toContain(shown(a, one));
  });
});

/** What another program could have put into the document. */
describe('a sketch that another program wrote', () => {
  const foreign = (at: Device, parent: TreeNodeId | undefined, fields: object): LoroTreeNode => {
    const node = sketchTree(at.doc).createNode(parent);
    for (const [name, value] of Object.entries(fields)) node.data.set(name, value as string);
    return node;
  };
  const words = (node: LoroTreeNode, text: string): void => {
    node.data.setContainer('text', new LoroText()).insert(0, text);
  };

  it('M01-01b of blocks with the same ID the oldest keeps it, whatever section they are in', () => {
    const { a, b, one, two, inOne, inTwo } = start();
    const [x] = write(a, inTwo, 'x') as [BlockRef];
    for (const parent of [inOne, inTwo]) words(foreign(a, parent, { id: x.id }), 'double');
    a.commit('foreign');
    exchange(a, b);
    const all = allBlocks(sketchesOf(a));
    expect(all.map(({ id }) => id).filter((id) => id === x.id)).toHaveLength(1);
    expect(new Set(all.map(({ id }) => id)).size).toBe(3);
    expect(sketchOf(a, two).blocks[0]).toMatchObject(x);
    expect(sketchesOf(b)).toEqual(sketchesOf(a));

    // The stand-in is stored with the author's next change, and then nobody needs it any more.
    const [copy] = sketchOf(a, one).blocks as [Block];
    expect(data(a, copy).get('id')).toBe(x.id);
    expect(must(repairBlock(a.doc, copy))).toBe(true);
    expect(must(repairBlock(a.doc, copy))).toBe(false);
    expect(data(a, copy).get('id')).toBe(copy.id);
    expect(sketchOf(a, one).blocks[0]?.id).toBe(copy.id);
  });

  it('M01-01b a block without an ID, or with something else there, has the same stand-in everywhere', () => {
    const { a, b, one, inOne } = start();
    for (const id of [undefined, 7, 'blk-', 'sec-00000000', null, { a: 1 }]) {
      words(foreign(a, inOne, id === undefined ? {} : { id }), 'x');
    }
    a.commit('foreign');
    exchange(a, b);
    const ids = sketchOf(a, one).blocks.map(({ id }) => id);
    expect(new Set(ids).size).toBe(6);
    for (const id of ids) expect(id).toMatch(/^blk-[0-9a-hjkmnp-tv-z]{8}$/);
    expect(sketchOf(b, one).blocks.map(({ id }) => id)).toEqual(ids);
  });

  it('M01-01b something else in place of a text stays, and its block is neither written into nor taken away', () => {
    const { a, one, two, inOne, inTwo } = start();
    const [outer] = write(a, inOne, 'outer') as [BlockRef];
    foreign(a, outer.node, { id: 'blk-00000001', text: 'a plain string' });
    foreign(a, outer.node, { id: 'blk-00000002', text: 7, gone: true });
    foreign(a, outer.node, { id: 'blk-00000003' })
      .data.setContainer('text', new LoroMap())
      .set('a', 1);
    foreign(a, outer.node, { id: 'blk-00000004', text: null });
    a.commit('foreign');
    const before = a.doc.opCount();
    const [block] = sketchOf(a, one).blocks as [Block];
    expect(block.children.map((child) => [textOf(child), child.unreadable])).toEqual([
      ['a plain string', ['text']],
      ['', ['text']],
      ['', ['text']],
      ['', []],
    ]);
    const [string, , , empty] = block.children as [Block, Block, Block, Block];
    const locked = { ok: false, error: { code: 'locked', id: string.id } };
    expect(blockText(a.doc, string)).toEqual(locked);
    expect(removeBlock(a.doc, string)).toEqual(locked);
    expect(removeBlock(a.doc, block).ok).toBe(false);
    expect(a.doc.opCount()).toBe(before);
    moveBlock(a, string, { parent: inTwo, index: 0 });
    expect(shown(a, two)).toBe('a plain string');
    writeWord(a, empty, 'typed');
    expect(shown(a, one)).toBe('outer(, ,  typed)');
  });

  it('M01-01b undoing the first word in a block without a text leaves what another device wrote there', () => {
    const { a, b, one, inOne } = start();
    foreign(a, inOne, { id: 'blk-00000001' });
    a.commit('foreign');
    exchange(a, b);
    const [block] = sketchOf(a, one).blocks as [Block];
    writeWord(a, block, 'mine');
    exchange(a, b);
    writeWord(b, block, 'theirs');
    exchange(a, b);
    a.undo();
    exchange(a, b);
    for (const at of [a, b]) expect(shown(at, one)).toBe(' theirs');
  });

  it('M01-01b fields and formatting this version does not know are named and stay', () => {
    const { a, one, inOne } = start();
    const node = foreign(a, inOne, {
      type: 'riddle',
      checked: 'yes',
      collapsed: true,
      colour: 'red',
    });
    const text = node.data.setContainer('text', new LoroText());
    text.insert(0, 'a b c d');
    text.mark({ start: 0, end: 1 }, 'glow', { strength: 3 });
    text.mark({ start: 2, end: 3 }, 'link', 'javascript:alert(1)');
    text.mark({ start: 4, end: 5 }, 'lang', 'la');
    text.mark({ start: 6, end: 7 }, '__proto__', { bold: true });
    a.commit('foreign');
    const [block] = sketchOf(a, one).blocks as [Block];
    expect(block).toMatchObject({
      ...{ type: 'thought', checked: false, collapsed: true, unreadable: ['type', 'checked'] },
    });
    expect(block.text.filter((run) => run.text !== ' ')).toEqual([
      { text: 'a', marks: {}, unknown: { glow: { strength: 3 } } },
      { text: 'b', marks: {}, unknown: { link: 'javascript:alert(1)' } },
      { text: 'c', marks: { lang: 'la' }, unknown: {} },
      // Loro does not tell of a mark with this name; it makes nothing bold.
      { text: 'd', marks: {}, unknown: {} },
    ]);
    must(writeBlock(a.doc, block, { checked: true }));
    expect(node.data.toJSON()).toMatchObject({ type: 'riddle', checked: true, colour: 'red' });
  });

  it('M01-01b blocks nested too deep stand side by side, in their order, and new ones go no deeper', () => {
    const { a, one, inOne } = start();
    const depth = 3_000;
    const nodes: LoroTreeNode[] = [];
    for (let level = 1; level <= depth; level++) {
      nodes.push(foreign(a, nodes.at(-1)?.id ?? inOne, { text: String(level) }));
    }
    a.commit('foreign');
    let blocks = sketchOf(a, one).blocks;
    for (let level = 1; level < MAX_DEPTH; level++) blocks = blocks[0]?.children ?? [];
    expect(blocks.map(textOf)).toEqual(nodes.map((_, at) => String(at + 1)).slice(MAX_DEPTH - 1));

    const [above, deepest] = nodes
      .slice(MAX_DEPTH - 2, MAX_DEPTH)
      .map(({ id }) => bearBlock(a.doc, { parent: id, index: 0 }, a.environment, () => false));
    expect(above?.ok).toBe(true);
    expect(deepest).toEqual({ ok: false, error: { code: 'too-deep' } });
  });

  it('M01-01b blocks are shown among the unsorted ones when they are where no section has them', () => {
    const { a, one, two, inOne, inTwo } = start();
    write(a, nodeOf(a, null), 'unsorted');
    words(foreign(a, undefined, { id: 'blk-00000001' }), 'loose');
    write(a, foreign(a, undefined, { section: 'sec-00000000' }).id, 'of no section');
    write(a, sketchTree(a.doc).createNode().id, 'second');
    expect(shown(a, null)).toBe('unsorted, second, of no section, loose');

    // Two nodes of one section are read as one; the one that the section names comes first.
    const other = foreign(a, undefined, { section: one });
    other.move(undefined, 0);
    write(a, other.id, 'other');
    write(a, inOne, 'first');
    expect(shown(a, one)).toBe('first, other');

    // A node that says nothing, not even its section, is one for unsorted blocks.
    write(a, inTwo, 'mine');
    treeNode(a, inTwo).data.set('section', 7);
    expect(sketchOf(a, two)).toEqual({ node: null, blocks: [] });
    expect(shown(a, null)).toBe('unsorted, mine, second, of no section, loose');
    ensureSketchRoots(a.doc);
    expect(nodeOf(a, two)).toBe(outlineNodes(a.doc).byId.get(two)?.node.data.get('sketch'));
    // All that is a block was read, and once.
    expect(blockIds(a.doc).size).toBe(allBlocks(sketchesOf(a)).length);
  });

  it('M01-01b a section known under a stand-in keeps its own sketch', () => {
    const { a, one, two, inOne, inTwo } = start();
    write(a, inOne, 'of one');
    write(a, inTwo, 'of two');
    // Another program gave the second section the ID of the first, also in its sketch.
    outlineNodes(a.doc).byId.get(two)?.node.data.set('id', one);
    treeNode(a, inTwo).data.set('section', one);
    const [first, second] = a.outline.sections;
    expect(first?.id).toBe(one);
    expect(shown(a, one)).toBe('of one');
    expect(shown(a, second?.id ?? null)).toBe('of two');
  });

  it('M01-01b an empty document has empty sketches', () => {
    const doc = new LoroDoc();
    expect(readSketches(doc)).toEqual({
      sections: new Map(),
      unsorted: { node: null, blocks: [] },
    });
    ensureSketchRoots(doc);
    expect(readSketch(doc, null)?.node).toBe(sketchTree(doc).roots()[0]?.id);
  });
});
