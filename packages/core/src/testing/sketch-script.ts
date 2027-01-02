// Random scripts for sketches on two devices (docs/tech/data-model.md, invariants 1 and 2), made
// like those for the outline: a step becomes a command only when it runs, against what that device
// sees then.
import * as fc from 'fast-check';
import type { BlockType, BlockId } from '../schema/block.ts';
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
} from '../commands/index.ts';
import { type BlockPlace, blockWords } from '../document/sketch-changes.ts';
import {
  type Block,
  type BlockRef,
  readSketches,
  type Sketch,
  type Sketches,
} from '../document/sketch.ts';
import type { TreeNodeId } from '../schema/values.ts';
import { type Device, type DeviceName, must, placeIn } from './outline-script.ts';

export const sketchesOf = ({ doc }: Device): Sketches => readSketches(doc);
export const allSketches = ({ sections, unsorted }: Sketches): readonly Sketch[] => [
  ...sections.values(),
  unsorted,
];
/** A block and all in it, in document order. */
export const withInner = (block: Block): readonly Block[] => [
  block,
  ...block.children.flatMap(withInner),
];
export const allBlocks = (sketches: Sketches): readonly Block[] =>
  allSketches(sketches).flatMap(({ blocks }) => blocks.flatMap(withInner));
export const textOf = ({ text }: Block): string => text.map((run) => run.text).join('');

export const createBlock = (at: Device, place: BlockPlace, text: string): BlockRef =>
  must(at.run(insertBlock, { place: placeIn(place), text }));

/**
 * A sketch to begin with: for each number a block, in the one before it with this index, or at the
 * top for one that is too large.
 */
export function plant(at: Device, sketch: TreeNodeId, parents: readonly number[]): BlockRef[] {
  const made: BlockRef[] = [];
  for (const [index, parent] of parents.entries()) {
    const into = made[parent]?.node ?? sketch;
    made.push(createBlock(at, { parent: into, index: Infinity }, `o${String(index)}`));
  }
  return made;
}

/** Two levels below the top, and a neighbour for each level. */
export const SHAPE = [9, 0, 0, 2, 2, 9, 9] as const;

export const moveBlock = (at: Device, block: BlockRef, place: BlockPlace): boolean =>
  must(at.run(moveBlocks, { blocks: [block], place: placeIn(place) }));

export function takeAway(at: Device, block: BlockRef): void {
  must(at.run(removeBlocks, { blocks: [block] }));
}

/** Puts a word at the end of a block. */
export function writeWord(at: Device, block: BlockRef, word: string): void {
  const edit = { at: must(blockWords(at.doc, block)).length, remove: '', insert: ` ${word}` };
  must(at.run(editBlockText, { block, edit }));
}

export function setType(at: Device, block: BlockRef, type: BlockType): void {
  must(at.run(setBlocks, { blocks: [block], changes: { type } }));
}

const pick = fc.nat({ max: 999 });
const KINDS = [
  ...['create', 'create', 'create', 'move', 'move', 'move', 'remove', 'word', 'type', 'collapse'],
  ...['indent', 'indent', 'outdent', 'outdent', 'split', 'split', 'join'],
] as const;

export type SketchStep =
  | {
      readonly device: DeviceName;
      readonly kind: (typeof KINDS)[number] | 'section';
      readonly block: number;
      /** Others selected with it, for what can be done with several at once, in any order. */
      readonly more: readonly number[];
      readonly parent: number;
      readonly index: number;
    }
  | { readonly device: DeviceName; readonly kind: 'undo' | 'redo'; readonly times: number }
  | { readonly kind: 'sync'; readonly to: DeviceName | 'both' };

const device = fc.constantFrom<DeviceName>('a', 'b');

/** What the author does to sketches, without undo. */
export const sketchAct = fc.record({
  device,
  kind: fc.constantFrom(...KINDS, 'section' as const),
  block: pick,
  more: fc.array(pick, { maxLength: 3 }),
  parent: pick,
  index: fc.nat({ max: 4 }),
});

export const sketchStep: fc.Arbitrary<SketchStep> = fc.oneof(
  { weight: 8, arbitrary: sketchAct },
  {
    weight: 3,
    arbitrary: fc.record({
      device,
      kind: fc.constantFrom('undo', 'undo', 'redo'),
      times: fc.integer({ min: 1, max: 4 }),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({ kind: fc.constant('sync'), to: fc.constantFrom('a', 'b', 'both') }),
  },
);

const choose = <T>(items: readonly T[], at: number): T | undefined => items[at % items.length];

/** The nodes blocks can go into: every sketch, and every block that is not in one of them. */
function parentsFor(sketches: Sketches, moving: readonly Block[]): readonly TreeNodeId[] {
  const inside = new Set(moving.flatMap(withInner).map(({ id }) => id));
  return [
    ...allSketches(sketches).flatMap(({ node }) => (node === null ? [] : [node])),
    ...allBlocks(sketches).flatMap(({ id, node }) => (inside.has(id) ? [] : [node])),
  ];
}

/** What the author can work in: not the sketches of sections that are deleted or withdrawn. */
export function openSketches(at: Device): Sketches {
  const { sections, unsorted } = sketchesOf(at);
  const open = new Set(at.outline.sections.map(({ id }) => id));
  return { sections: new Map([...sections].filter(([id]) => open.has(id))), unsorted };
}

/** What a step did, for the account a test keeps. */
export interface Done {
  readonly created?: BlockId;
  /** The blocks the author took away, as they were on that device. */
  readonly removed?: readonly Block[];
  /** The block whose words went to another one. */
  readonly carried?: Block;
}

/** Runs a step of one device, or nothing when it finds nothing to act on. */
export function runSketchStep(
  at: Device,
  step: Exclude<SketchStep, { kind: 'sync' }>,
  word: string,
): Done {
  if ('times' in step) {
    for (let time = 0; time < step.times; time++) at[step.kind]();
    return {};
  }
  if (step.kind === 'section') {
    at.create(word, { parent: null, index: step.index });
    return {};
  }
  const sketches = openSketches(at);
  const all = allBlocks(sketches);
  const { kind, index } = step;
  if (kind === 'create') {
    const parent = choose(parentsFor(sketches, []), step.parent);
    return parent === undefined ? {} : { created: createBlock(at, { parent, index }, word).id };
  }
  const block = choose(all, step.block);
  if (block === undefined) return {};
  const blocks = [block, ...step.more.flatMap((other) => choose(all, other) ?? [])];
  switch (kind) {
    case 'move': {
      const parent = choose(parentsFor(sketches, blocks), step.parent);
      if (parent !== undefined) must(at.run(moveBlocks, { blocks, place: { parent, index } }));
      return {};
    }
    case 'indent':
      must(at.run(indentBlocks, { blocks }));
      return {};
    case 'outdent':
      must(at.run(outdentBlocks, { blocks }));
      return {};
    case 'word':
      writeWord(at, block, word);
      return {};
    case 'type': {
      const type = index > 1 ? 'claim' : 'question';
      must(at.run(setBlocks, { blocks, changes: { type, checked: index > 2 } }));
      return {};
    }
    case 'collapse':
      must(at.run(setBlocks, { blocks, changes: { collapsed: index > 1 } }));
      return {};
    case 'remove':
      must(at.run(removeBlocks, { blocks }));
      return { removed: blocks.flatMap(withInner) };
    case 'split': {
      // In front of a blank or at the end, so that no word is cut in two.
      const text = textOf(block);
      const places = [...text.matchAll(/ |$/g)].map((match) => match.index);
      const before = text.slice(0, choose(places, step.parent));
      return { created: must(at.run(splitBlock, { block, before })).id, carried: block };
    }
    case 'join': {
      const inside = new Set(withInner(block).map(({ id }) => id));
      const into = choose(
        all.filter(({ id }) => !inside.has(id)),
        step.parent,
      );
      if (into === undefined) return {};
      must(at.run(joinBlocks, { block, into }));
      return { carried: block };
    }
  }
}
