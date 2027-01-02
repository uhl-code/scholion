import { LoroDoc, LoroMap, LoroText, type LoroTreeNode } from 'loro-crdt';
import { afterEach, describe, expect, it } from 'vitest';
import { standInId } from '../id.ts';
import { BLOCK_TYPES, MAX_DEPTH } from '../schema/block.ts';
import { exchange, must } from '../testing/outline-script.ts';
import {
  createBlock,
  allBlocks,
  moveBlock,
  setType,
  sketchesOf,
  takeAway,
  textOf,
  writeWord,
} from '../testing/sketch-script.ts';
import {
  data,
  foreign,
  freeDevices,
  nodeOf,
  shown,
  sketchOf,
  start,
  treeNode,
  words,
  write,
} from '../testing/sketches.ts';
import { readMeta } from './meta.ts';
import { outlineNodes } from './outline-nodes.ts';
import { bearBlock, blockText, removeBlock, repairBlock, writeBlock } from './sketch-changes.ts';
import { blockIds, ensureSketchRoots } from './sketch-nodes.ts';
import { type Block, type BlockRef, readSketch, readSketches } from './sketch.ts';
import { repairSection } from './outline-changes.ts';
import { outlineTree, sketchTree } from './trees.ts';

afterEach(freeDevices);

describe('the sketches of a project', () => {
  it('SKZ-02 a block can be of every type', () => {
    const { a, one, inOne } = start();
    const types = ['thought', 'question', 'claim', 'pro', 'contra', 'evidence', 'definition'];
    types.push('example', 'quote', 'formula', 'todo', 'note', 'embed', 'ink');
    expect(BLOCK_TYPES).toEqual(types);
    for (const type of BLOCK_TYPES)
      setType(a, createBlock(a, { parent: inOne, index: 99 }, type), type);
    expect(sketchOf(a, one).blocks.map(({ type }) => type)).toEqual(types);
  });

  it.each([
    ['link', 'https://example.org/a?b=1#c', true],
    ['link', 'HTTP://example.org', true],
    ['link', 'mailto:a@example.org', true],
    ['link', 'file:///etc/passwd', false],
    ['link', 'https://', false],
    ['link', 'https://a b', false],
    ['link', 'http\u017f://example.org', false],
    ['link', 'https://example.org/\u202egro', false],
    ['link', 'https://[2001:db8::1]/a', true],
    ['link', 'http://[', false],
    ['link', 'https://müller.example/ß', true],
    ['link', 'javascript:alert(1)', false],
    ['lang', 'grc', true],
    ['lang', 'not a language', false],
    ['bold', true, true],
    ['bold', false, false],
    ['bold', 'yes', false],
  ] as const)('SKZ-03 formatting %s: %s is understood: %s', (name, value, isKnown) => {
    const { a, one, inOne } = start();
    const [block] = write(a, inOne, 'x') as [BlockRef];
    must(blockText(a.doc, block)).mark({ start: 0, end: 1 }, name, value);
    const known = { [name]: value };
    expect(sketchOf(a, one).blocks[0]?.text).toEqual([
      { text: 'x', marks: isKnown ? known : {}, unknown: isKnown ? {} : known },
    ]);
  });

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
    // A field that was set once stays, also with its default.
    must(writeBlock(a.doc, reason, { type: 'thought', checked: false }));
    expect(data(a, reason).keys().sort()).toEqual(['checked', 'collapsed', 'id', 'text', 'type']);
    const before = a.doc.opCount();
    expect(must(writeBlock(a.doc, reason, { type: 'thought' }))).toBe(false);
    expect(a.doc.opCount()).toBe(before);
  });
});

/** What another program could have put into the document. */
describe('a sketch that another program wrote', () => {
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
      ['a plain string', []],
      ['', ['text']],
      ['', ['text']],
      ['', []],
    ]);
    const [string, seven, , empty] = block.children as [Block, Block, Block, Block];
    const locked = { ok: false, error: { code: 'locked', id: seven.id } };
    expect(blockText(a.doc, seven)).toEqual(locked);
    expect(removeBlock(a.doc, seven)).toEqual(locked);
    expect(removeBlock(a.doc, block).ok).toBe(false);
    expect(a.doc.opCount()).toBe(before);
    moveBlock(a, string, { parent: inTwo, index: 0 });
    moveBlock(a, seven, { parent: inTwo, index: 1 });
    expect(shown(a, two)).toBe('a plain string, ');
    expect(data(a, seven).get('text')).toBe(7);
    writeWord(a, empty, 'typed');
    expect(shown(a, one)).toBe('outer(,  typed)');
    // Plain words become a text with the next writing, and can be taken away.
    writeWord(a, string, 'typed');
    expect(shown(a, two)).toBe('a plain string typed, ');
    const [plain] = [foreign(a, inTwo, { id: 'blk-00000005', text: 'plain', gone: true })];
    expect(shown(a, two)).toBe('a plain string typed, , plain');
    takeAway(a, { id: 'blk-00000005', node: plain.id });
    expect(shown(a, two)).toBe('a plain string typed, ');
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
    expect(
      block.text.map((run) => ({ ...run, text: run.text.trim() })).filter(({ text }) => text),
    ).toEqual([
      { text: 'a', marks: {}, unknown: { glow: { strength: 3 } } },
      { text: 'b', marks: {}, unknown: { link: 'javascript:alert(1)' } },
      { text: 'c', marks: { lang: 'la' }, unknown: {} },
      // Loro does not tell of a mark with this name; it makes nothing bold.
      { text: 'd', marks: {}, unknown: {} },
    ]);
    must(writeBlock(a.doc, block, { checked: true }));
    expect(node.data.toJSON()).toMatchObject({ type: 'riddle', checked: true, colour: 'red' });
  });

  it('M01-01b formatting that would fill the memory is left out and named, and no word is lost', () => {
    const { a, one, inOne } = start();
    const [x, y, z] = write(a, inOne, 'x '.repeat(500), 'y😀'.repeat(60), 'z') as [
      BlockRef,
      BlockRef,
      BlockRef,
    ];
    const many = must(blockText(a.doc, x));
    for (let at = 0; at < 1_000; at += 2) many.mark({ start: at, end: at + 1 }, 'bold', true);
    many.mark({ start: 0, end: 1_000 }, 'glow', 'x'.repeat(100_000));
    // What an author does with a text is far from that, also where it is cut in pieces for reading.
    const some = must(blockText(a.doc, y));
    some.mark({ start: 0, end: 180 }, 'glow', { strength: 3, colour: ['red'] });
    some.mark({ start: 90, end: 180 }, 'bold', true);
    const nested = must(blockText(a.doc, z));
    for (let index = 0; index < 200; index++) {
      nested.mark({ start: 0, end: 1 }, `m${String(index)}`, 'x'.repeat(1_000));
    }
    const [first, second, third] = sketchOf(a, one).blocks as [Block, Block, Block];
    expect([first, second, third].map(({ unreadable }) => unreadable)).toEqual([
      ...[['formatting'], [], ['formatting']],
    ]);
    expect([textOf(first), textOf(second), textOf(third)]).toEqual([
      ...['x '.repeat(500), 'y😀'.repeat(60), 'z'],
    ]);
    const glow = { glow: { strength: 3, colour: ['red'] } };
    expect(second.text).toEqual([
      { text: 'y😀'.repeat(30), marks: {}, unknown: glow },
      { text: 'y😀'.repeat(30), marks: { bold: true }, unknown: glow },
    ]);
  });

  it('M01-01b taking a block away leaves those that are shown beside it because they are nested too deep', () => {
    const { a, inOne } = start();
    const nodes: LoroTreeNode[] = [];
    for (let level = 1; level <= MAX_DEPTH + 2; level++) {
      nodes.push(foreign(a, nodes.at(-1)?.id ?? inOne, { text: String(level) }));
    }
    a.commit('foreign');
    const all = (): string[] => allBlocks(sketchesOf(a)).map(textOf);
    const at = (level: number): Block => {
      const found = allBlocks(sketchesOf(a)).find((block) => textOf(block) === String(level));
      if (found === undefined) throw new Error('no such block');
      return found;
    };
    takeAway(a, at(MAX_DEPTH));
    expect(all().slice(-3)).toEqual(['99', '101', '102']);
    takeAway(a, at(MAX_DEPTH - 1));
    expect(all().at(-1)).toBe('98');
    a.undo();
    expect(all().slice(-3)).toEqual(['99', '101', '102']);
    a.undo();
    expect(all().slice(-3)).toEqual(['100', '101', '102']);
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
    expect(shown(a, null)).toBe('unsorted, second, loose, of no section');

    // Two nodes of one section are read as one; the one that the section names comes first.
    const other = foreign(a, undefined, { section: one });
    other.move(undefined, 0);
    write(a, other.id, 'other');
    write(a, inOne, 'first');
    expect(shown(a, one)).toBe('first, other');

    // A node that does not say whose it is belongs to the section that names it.
    write(a, inTwo, 'mine');
    treeNode(a, inTwo).data.set('section', 7);
    expect(shown(a, two)).toBe('mine');
    expect(shown(a, null)).toBe('unsorted, second, loose, of no section');
    ensureSketchRoots(a.doc);
    expect(nodeOf(a, two)).toBe(inTwo);
    expect(treeNode(a, inTwo).data.get('section')).toBe(two);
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
    // Once the stand-in is stored, the two name each other again (invariant 1).
    if (second === undefined) throw new Error('no second section');
    must(repairSection(a.doc, second.id));
    ensureSketchRoots(a.doc);
    expect(treeNode(a, inTwo).data.get('section')).toBe(second.id);
    expect(treeNode(a, inOne).data.get('section')).toBe(one);
  });

  it('M01-01b of two sections that name the same node, the one it names has it, and the other gets its own', () => {
    const { a, one, two, inOne, inTwo } = start();
    write(a, inTwo, 'of two');
    outlineNodes(a.doc).byId.get(one)?.node.data.set('sketch', inTwo);
    expect(shown(a, two)).toBe('of two');
    expect(nodeOf(a, one)).toBe(inOne);
    sketchTree(a.doc).delete(inOne);
    expect(sketchOf(a, one)).toEqual({ node: null, blocks: [] });
    ensureSketchRoots(a.doc);
    expect([inOne, inTwo]).not.toContain(nodeOf(a, one));
    expect(shown(a, two)).toBe('of two');
  });

  it('M01-01b the node of a section that is not there never becomes the one for unsorted blocks', () => {
    const { a } = start();
    sketchTree(a.doc).delete(nodeOf(a, null));
    const homeless = foreign(a, undefined, { section: 'sec-00000000' });
    write(a, homeless.id, 'of no section');
    expect(sketchOf(a, null).node).toBe(null);
    ensureSketchRoots(a.doc);
    expect(nodeOf(a, null)).not.toBe(homeless.id);
    expect(nodeOf(a, null)).toBe(readMeta(a.doc).value.unsortedRootId);
    expect(shown(a, null)).toBe('of no section');
  });

  it('M01-01b a block at the top of the tree is one, whether it has an ID or only a text', () => {
    const { a } = start();
    words(foreign(a, undefined, {}), 'only words');
    foreign(a, undefined, { id: 'blk-00000001' });
    expect(shown(a, null)).toBe('only words, ');
  });

  it('M01-01b however many stand-ins another program has taken, each block and section has an ID', () => {
    const { a, b, one, inOne } = start();
    const block = foreign(a, inOne, {});
    const section = outlineTree(a.doc).createNode();
    for (const { prefix, node, make } of [
      { prefix: 'blk', node: block, make: () => foreign(a, inOne, {}) },
      { prefix: 'sec', node: section, make: () => outlineTree(a.doc).createNode() },
    ] as const) {
      const taken = new Set<string>();
      while (taken.size < 150) taken.add(standInId(prefix, node.id, (id) => taken.has(id)));
      for (const id of taken) make().data.set('id', id);
    }
    a.commit('foreign');
    exchange(a, b);
    for (const at of [a, b]) {
      expect(sketchOf(at, one).blocks).toHaveLength(151);
      expect(at.outline.sections).toHaveLength(2 + 151);
      expect(new Set(blockIds(at.doc).values()).size).toBe(151);
    }
    expect(sketchesOf(b)).toEqual(sketchesOf(a));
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
