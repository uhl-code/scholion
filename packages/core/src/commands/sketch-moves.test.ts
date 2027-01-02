// Blocks that go elsewhere, one or many at once: moved, indented and taken out.
import { afterEach, describe, expect, it } from 'vitest';
import type { Block, BlockRef } from '../document/sketch.ts';
import { MAX_DEPTH } from '../schema/block.ts';
import { type Device, exchange, must } from '../testing/outline-script.ts';
import { allBlocks, createBlock, sketchesOf } from '../testing/sketch-script.ts';
import {
  data,
  freeDevices,
  shown,
  sketchOf,
  start,
  write,
  failed,
  refused,
} from '../testing/sketches.ts';
import {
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

describe('SKZ-01 moving', () => {
  it('M01-02a takes several blocks along in the order of the page, each with all in it, as one step', () => {
    const { a, one, two, inOne, inTwo } = start();
    const [first, , third, fourth, fifth] = write(a, inOne, 'v', 'w', 'x', 'y', 'z') as [
      ...[BlockRef, BlockRef, BlockRef, BlockRef, BlockRef],
    ];
    const [inner] = write(a, third.node, 'inner') as [BlockRef];
    const move = (blocks: BlockRef[], parent: typeof inOne, index: number | null) =>
      must(a.run(moveBlocks, { blocks, place: { parent, index } }));
    // The index counts without what moves; what is in a moved block goes with it.
    expect(move([first, third, inner, fourth], inOne, 1)).toBe(true);
    expect(shown(a, one)).toBe('w, v, x(inner), y, z');
    expect(move([first, third, fourth], inOne, 1)).toBe(false);
    expect(move([fourth, fifth], inOne, null)).toBe(false);
    expect(move([fifth, fourth], inTwo, 0)).toBe(true);
    expect([shown(a, one), shown(a, two)]).toEqual(['w, v, x(inner)', 'y, z']);
    a.undo();
    expect([shown(a, one), shown(a, two)]).toEqual(['w, v, x(inner), y, z', '']);
    a.undo();
    expect(shown(a, one)).toBe('v, w, x(inner), y, z');
  });

  it('M01-02a is refused into one of the blocks, and then none of them moves', () => {
    const { a, inOne, inTwo } = start();
    const [x, y] = write(a, inOne, 'x', 'y') as [BlockRef, BlockRef];
    const [inner] = write(a, y.node, 'inner') as [BlockRef];
    const gone: BlockRef = { id: 'blk-00000000', node: '7@7' };
    const move = (blocks: BlockRef[], parent: typeof inOne) =>
      refused(a, () => a.run(moveBlocks, { blocks, place: { parent, index: 0 } }));
    expect(move([x, y], inner.node)).toEqual(failed({ code: 'inside-itself' }));
    expect(move([x, gone], inTwo)).toEqual(failed({ code: 'no-such-block', node: '7@7' }));
    expect(move([x], '7@7')).toEqual(failed({ code: 'no-such-block', node: '7@7' }));
  });
});

describe('a section that another device has deleted', () => {
  it('M01-02a takes no blocks any more, which nobody would see there', () => {
    for (const isWithdrawn of [false, true]) {
      const { a, b, one, two, inOne, inTwo } = start();
      const section = isWithdrawn ? b.create('Three', { parent: null, index: 2 }) : two;
      exchange(a, b);
      const parent = isWithdrawn ? (sketchOf(a, section).node ?? inTwo) : inTwo;
      const [x] = write(a, inOne, 'x') as [BlockRef];
      const [there] = write(a, parent, 'there') as [BlockRef];
      if (isWithdrawn) b.undo();
      else b.trash(two);
      exchange(a, b);
      const error = failed({ code: 'not-in-outline', id: section });
      for (const at of [parent, { section }, there.node]) {
        const place = { parent: at, index: 0 };
        expect(refused(a, () => a.run(moveBlocks, { blocks: [x], place }))).toEqual(error);
        expect(refused(a, () => a.run(insertBlock, { place, text: 'new' }))).toEqual(error);
      }
      expect(refused(a, () => a.run(joinBlocks, { block: x, into: there }))).toEqual(error);
      expect(refused(a, () => a.run(splitBlock, { block: there, before: 'th' }))).toEqual(error);
      // Out of it is another matter.
      must(a.run(moveBlocks, { blocks: [there], place: { parent: inOne, index: null } }));
      expect(shown(a, one)).toBe('x, there');
    }
  });
});

describe('a selection', () => {
  it('M01-02a is worked through from top to bottom, in whatever order it comes', () => {
    const { a, one, two, inOne, inTwo } = start();
    const [w, x, y, z] = write(a, inOne, 'w', 'x', 'y', 'z') as [
      ...[BlockRef, BlockRef, BlockRef, BlockRef],
    ];
    must(a.run(indentBlocks, { blocks: [z, x, y] }));
    expect(shown(a, one)).toBe('w(x, y, z)');
    must(a.run(outdentBlocks, { blocks: [z, x] }));
    expect(shown(a, one)).toBe('w, x(y), z');
    // Also over several sketches, those of the outline in its order.
    const [v] = write(a, inTwo, 'v') as [BlockRef];
    const place = { parent: { section: null }, index: null };
    must(a.run(moveBlocks, { blocks: [v, z, y, w], place }));
    expect([shown(a, one), shown(a, two), shown(a, null)]).toEqual(['x', '', 'w, y, z, v']);
    a.place(two, { parent: null, index: 0 });
    must(a.run(moveBlocks, { blocks: [w], place: { parent: inOne, index: null } }));
    must(a.run(moveBlocks, { blocks: [v], place: { parent: inTwo, index: null } }));
    must(a.run(moveBlocks, { blocks: [w, v], place }));
    expect(shown(a, null)).toBe('y, z, v, w');
  });

  it('M01-02a keeps every line in its place when blocks of different levels go out', () => {
    const { a, one, inOne } = start();
    const [w] = write(a, inOne, 'w', 'end') as [BlockRef];
    const [x, y] = write(a, w.node, 'x', 'y', 'z') as [BlockRef, BlockRef];
    const [p] = write(a, y.node, 'p', 'r') as [BlockRef];
    for (const blocks of [
      [x, p],
      [p, x],
    ]) {
      must(a.run(outdentBlocks, { blocks }));
      expect(shown(a, one)).toBe('w, x(y, p(r), z), end');
      a.undo();
      expect(shown(a, one)).toBe('w(x, y(p, r), z), end');
    }
  });

  it('M01-02a leaves out what another device has just taken away', () => {
    const { a, b, one, inOne } = start();
    const [, y, z] = write(a, inOne, 'x', 'y', 'z', 'w') as [BlockRef, BlockRef, BlockRef];
    write(a, z.node, 'inner');
    exchange(a, b);
    must(b.run(removeBlocks, { blocks: [y] }));
    exchange(a, b);
    expect(must(a.run(indentBlocks, { blocks: [y] }))).toBe(false);
    expect(must(a.run(outdentBlocks, { blocks: [y] }))).toBe(false);
    must(a.run(indentBlocks, { blocks: [y, z] }));
    expect(shown(a, one)).toBe('x(z(inner)), w');
  });
});

describe('SKZ-01 indenting', () => {
  it('M01-02a leaves a closed block closed that gets no others into it', () => {
    const { a, inOne } = start();
    const [w] = write(a, inOne, 'w') as [BlockRef];
    const [x] = write(a, w.node, 'x') as [BlockRef];
    write(a, x.node, 'inner');
    must(a.run(setBlocks, { blocks: [x], changes: { collapsed: true } }));
    must(a.run(outdentBlocks, { blocks: [x] }));
    expect(data(a, x).get('collapsed')).toBe(true);
  });

  it('M01-02a puts blocks at the end of the one above, which opens', () => {
    const { a, one, inOne } = start();
    const [w, x, y, z] = write(a, inOne, 'w', 'x', 'y', 'z') as [
      ...[BlockRef, BlockRef, BlockRef, BlockRef],
    ];
    write(a, w.node, 'inner');
    must(a.run(setBlocks, { blocks: [w], changes: { collapsed: true } }));
    expect(must(a.run(indentBlocks, { blocks: [x, y] }))).toBe(true);
    expect(shown(a, one)).toBe('w(inner, x, y), z');
    expect(now(a, w).collapsed).toBe(false);
    a.undo();
    expect(shown(a, one)).toBe('w(inner), x, y, z');
    expect(now(a, w).collapsed).toBe(true);
    // The first one has nothing above it; the others do not go into it, as it is selected itself.
    expect(must(a.run(indentBlocks, { blocks: [w, x] }))).toBe(false);
    expect(must(a.run(indentBlocks, { blocks: [x, z] }))).toBe(true);
    expect(shown(a, one)).toBe('w(inner, x), y(z)');
  });

  it('M01-02a stops where blocks would not be shown any deeper', () => {
    const { a, inOne } = start();
    let parent = inOne;
    for (let level = 1; level < MAX_DEPTH; level++) {
      parent = createBlock(a, { parent, index: 0 }, String(level)).node;
    }
    const [x, y] = write(a, parent, 'x', 'y') as [BlockRef, BlockRef];
    expect(refused(a, () => a.run(indentBlocks, { blocks: [y] }))).toEqual(
      failed({ code: 'too-deep' }),
    );
    const place = { parent: x.node, index: 0 };
    expect(refused(a, () => a.run(insertBlock, { place }))).toEqual(failed({ code: 'too-deep' }));
  });
});

describe('SKZ-01 outdenting', () => {
  it('M01-02a puts blocks behind the one they were in, and what followed them goes into them', () => {
    const { a, one, inOne } = start();
    const [w] = write(a, inOne, 'w', 'end') as [BlockRef];
    const [, x, , y] = write(a, w.node, 'a', 'x', 'b', 'y', 'c') as [
      ...[BlockRef, BlockRef, BlockRef, BlockRef],
    ];
    write(a, x.node, 'inner');
    must(a.run(setBlocks, { blocks: [x], changes: { collapsed: true } }));
    expect(must(a.run(outdentBlocks, { blocks: [x, y] }))).toBe(true);
    expect(shown(a, one)).toBe('w(a), x(inner, b), y(c), end');
    expect(now(a, x).collapsed).toBe(false);
    a.undo();
    expect(shown(a, one)).toBe('w(a, x(inner), b, y, c), end');
    expect(must(a.run(outdentBlocks, { blocks: [w] }))).toBe(false);
  });

  it('M01-02a works at the deepest level, where nothing gets any deeper', () => {
    const { a, inOne } = start();
    let parent = inOne;
    for (let level = 1; level < MAX_DEPTH; level++) {
      parent = createBlock(a, { parent, index: 0 }, String(level)).node;
    }
    const [x] = write(a, parent, 'x', 'y') as [BlockRef];
    expect(must(a.run(outdentBlocks, { blocks: [x] }))).toBe(true);
    expect(now(a, x).children).toHaveLength(1);
  });
});
