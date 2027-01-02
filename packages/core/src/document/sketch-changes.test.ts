import type { LoroTreeNode } from 'loro-crdt';
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_DEPTH } from '../schema/block.ts';
import { type Device, exchange, must } from '../testing/outline-script.ts';
import {
  allBlocks,
  createBlock,
  moveBlock,
  sketchesOf,
  takeAway,
  writeWord,
} from '../testing/sketch-script.ts';
import {
  foreign,
  freeDevices,
  shown,
  sketchOf,
  start,
  treeNode,
  words,
  write,
} from '../testing/sketches.ts';
import {
  bearBlock,
  type BlockPlace,
  blockText,
  removeBlock,
  repairBlock,
  showBlock,
  withAll,
  writeBlock,
} from './sketch-changes.ts';
import { type Block, type BlockRef } from './sketch.ts';
import { checkMove, selectBlocks } from './sketch-moves.ts';
import { blockIds } from './sketch-nodes.ts';
import { sketchTree } from './trees.ts';

afterEach(freeDevices);

function canMove(at: Device, block: BlockRef, { parent }: BlockPlace) {
  const selected = selectBlocks(at.doc, [block]);
  return selected.ok ? checkMove(at.doc, selected.value, parent) : selected;
}

describe('changes of a sketch', () => {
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
    createBlock(a, { parent: inOne, index: 0 }, 'top');
    expect(shown(a, one)).toBe('top, x(first, z)');
    // With all in it into another section, where it keeps its ID.
    moveBlock(a, x, { parent: inTwo, index: 0 });
    expect([shown(a, one), shown(a, two)]).toEqual(['top', 'x(first, z)']);
    expect(sketchOf(a, two).blocks[0]?.id).toBe(x.id);
  });

  it('M01-01b a hidden block counts for its place only once there is a block to show in it', () => {
    const { a, b, one, inOne } = start();
    const [x] = write(a, inOne, 'x', 'y') as [BlockRef, BlockRef];
    exchange(a, b);
    takeAway(a, x);
    createBlock(b, { parent: x.node, index: 0 }, 'inner');
    createBlock(a, { parent: inOne, index: 1 }, 'z');
    exchange(a, b);
    expect(shown(a, one)).toBe('(inner), y, z');
    createBlock(a, { parent: inOne, index: 1 }, 'second');
    expect(shown(a, one)).toBe('(inner), second, y, z');
  });

  it('M01-01b no move goes deeper than blocks are shown, but what is too deep can come up', () => {
    const { a, one, inOne } = start();
    const chain = (length: number): BlockRef[] => {
      const made: BlockRef[] = [];
      for (let level = 0; level < length; level++) {
        made.push(createBlock(a, { parent: made.at(-1)?.node ?? inOne, index: 0 }, 'x'));
      }
      return made;
    };
    const [long, short] = [chain(MAX_DEPTH - 1), chain(3)];
    const into = (at: BlockRef | undefined) => ({ parent: at?.node ?? inOne, index: 0 });
    const [top] = short as [BlockRef];
    const before = a.doc.opCount();
    expect(canMove(a, top, into(long.at(-1)))).toEqual({
      ...{ ok: false, error: { code: 'too-deep' } },
    });
    expect(a.doc.opCount()).toBe(before);
    expect(moveBlock(a, top, into(long.at(-3)))).toBe(true);
    expect(canMove(a, top, into(long.at(-2))).ok).toBe(false);
    // Another program nests them deeper: they can go anywhere that is not deeper still.
    sketchTree(a.doc).move(top.node, long.at(-1)?.node);
    a.commit('foreign');
    expect(moveBlock(a, top, into(long.at(-2)))).toBe(true);
    expect(moveBlock(a, top, into(undefined))).toBe(true);
    expect(sketchOf(a, one).blocks).toHaveLength(2);
  });

  it('M01-01b a hundred thousand blocks in one are found', () => {
    // So many arguments of one call would overflow the stack. Loro would take 24 s to make the nodes
    // on a slow machine, so these only look like some.
    const inner = { children: () => undefined } as unknown as LoroTreeNode;
    const all = Array.from({ length: 200_000 }, () => inner);
    const block = { children: () => all } as unknown as LoroTreeNode;
    expect(withAll(block)).toHaveLength(200_001);
  });

  it('M01-01b a reference that is older than the ID of its block does not bring the old one back', () => {
    const { a, b, one, two, inOne, inTwo } = start();
    const [x] = write(a, inOne, 'x') as [BlockRef];
    const copy = foreign(a, inTwo, { id: x.id });
    words(copy, 'copy');
    a.commit('foreign');
    exchange(a, b);
    // Device b has looked at the block before device a stores its stand-in.
    const old: BlockRef = { id: x.id, node: copy.id };
    const [now] = sketchOf(a, two).blocks as [Block];
    expect(must(repairBlock(a.doc, now))).toBe(true);
    a.commit('sys:repair');
    exchange(a, b);
    expect(must(repairBlock(b.doc, old))).toBe(false);
    writeWord(b, old, 'more');
    expect(
      new Set([...blockIds(b.doc)].map(([node]) => treeNode(b, node).data.get('id'))).size,
    ).toBe(2);
    expect(sketchOf(b, one).blocks[0]?.id).toBe(x.id);
  });

  it('M01-01b what cannot be done is refused, and nothing is written', () => {
    const { a, b, inOne, inTwo } = start();
    const [x] = write(a, inOne, 'x') as [BlockRef];
    const [inner] = write(a, x.node, 'inner') as [BlockRef];
    const before = a.doc.opCount();
    const nowhere: BlockRef = { id: 'blk-00000000', node: '7@7' };
    const missing = { ok: false, error: { code: 'no-such-block', node: '7@7' } };
    const place = { parent: inOne, index: 0 };
    expect(canMove(a, x, { parent: inner.node, index: 0 })).toEqual({
      ...{ ok: false, error: { code: 'inside-itself' } },
    });
    expect(canMove(a, x, { parent: x.node, index: 0 }).ok).toBe(false);
    for (const result of [
      canMove(a, nowhere, place),
      canMove(a, x, { parent: '7@7', index: 0 }),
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
    for (const result of [canMove(a, notABlock, place), removeBlock(a.doc, notABlock)]) {
      expect(result).toEqual({ ok: false, error: { code: 'no-such-block', node: inTwo } });
    }
    expect(a.doc.opCount()).toBe(before);
    // Nor is one there that another program has deleted.
    exchange(a, b);
    sketchTree(b.doc).delete(x.node);
    b.commit('foreign');
    exchange(a, b);
    expect(canMove(a, inner, place).ok).toBe(false);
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
    // Without one there is no block either.
    const before = a.doc.opCount();
    expect(() => bearBlock(a.doc, { parent: inOne, index: 0 }, a.environment, () => true)).toThrow(
      'No free ID',
    );
    expect(a.doc.opCount()).toBe(before);
  });
});

describe('sketches on two devices', () => {
  it('M01-01b an insertion between two that came from two devices leaves a move of the other device alone', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { a, b, one, inOne, inTwo } = start(seed);
      const at = { parent: inOne, index: 0 };
      const first = createBlock(a, at, 'a');
      createBlock(b, at, 'b');
      exchange(a, b);
      moveBlock(a, first, { parent: inTwo, index: 0 });
      createBlock(b, { parent: inOne, index: 1 }, 'between');
      exchange(a, b);
      for (const device of [a, b]) expect(shown(device, one)).not.toContain('a');
    }
  });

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
