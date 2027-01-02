// Random scripts for sketches on two devices (docs/tech/data-model.md, invariants 1 and 2), made
// like those for the outline: a step becomes a command only when it runs, against what that device
// sees then.
import * as fc from 'fast-check';
import type { BlockType, BlockId } from '../schema/block.ts';
import {
  bearBlock,
  type BlockPlace,
  blockText,
  placeBlock,
  removeBlock,
  repairBlock,
  showBlock,
  writeBlock,
} from '../document/sketch-changes.ts';
import { blockIds } from '../document/sketch-nodes.ts';
import {
  type Block,
  type BlockRef,
  readSketches,
  type Sketch,
  type Sketches,
} from '../document/sketch.ts';
import type { TreeNodeId } from '../schema/values.ts';
import { type Device, type DeviceName, must, SYSTEM } from './outline-script.ts';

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

export function createBlock(at: Device, place: BlockPlace, text: string): BlockRef {
  const ids = new Set<string>(blockIds(at.doc).values());
  const block = must(bearBlock(at.doc, place, at.environment, (id) => ids.has(id)));
  at.commit(`${SYSTEM}bear`);
  must(showBlock(at.doc, block));
  must(blockText(at.doc, block)).insert(0, text);
  at.commit('create');
  return block;
}

/** What the command layer does before an author's change, in a commit that undo leaves out. */
function prepare(at: Device, block: BlockRef): void {
  must(repairBlock(at.doc, block));
  at.commit(`${SYSTEM}repair`);
}

export function moveBlock(at: Device, block: BlockRef, place: BlockPlace): boolean {
  prepare(at, block);
  const isChanged = must(placeBlock(at.doc, block, place));
  at.commit('move');
  return isChanged;
}

export function takeAway(at: Device, block: BlockRef): void {
  must(removeBlock(at.doc, block));
  at.commit('remove');
}

/** Puts a word at the end of a block. */
export function writeWord(at: Device, block: BlockRef, word: string): void {
  prepare(at, block);
  const text = must(blockText(at.doc, block));
  text.insert(text.length, ` ${word}`);
  at.commit('word');
}

export function setType(at: Device, block: BlockRef, type: BlockType): void {
  prepare(at, block);
  must(writeBlock(at.doc, block, { type }));
  at.commit('type');
}

const pick = fc.nat({ max: 999 });
const KINDS = ['create', 'create', 'move', 'move', 'move', 'remove', 'word', 'type'] as const;

export type SketchStep =
  | {
      readonly device: DeviceName;
      readonly kind: (typeof KINDS)[number] | 'section';
      readonly block: number;
      readonly parent: number;
      readonly index: number;
    }
  | { readonly device: DeviceName; readonly kind: 'undo' | 'redo'; readonly times: number }
  | { readonly kind: 'sync'; readonly to: DeviceName | 'both' };

const device = fc.constantFrom<DeviceName>('a', 'b');

export const sketchStep: fc.Arbitrary<SketchStep> = fc.oneof(
  {
    weight: 8,
    arbitrary: fc.record({
      device,
      kind: fc.constantFrom(...KINDS, 'section' as const),
      block: pick,
      parent: pick,
      index: fc.nat({ max: 4 }),
    }),
  },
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

/** The nodes a block can go into: every sketch, and every block that is not in it. */
function parentsFor(sketches: Sketches, moving?: Block): readonly TreeNodeId[] {
  const inside = new Set(moving === undefined ? [] : withInner(moving).map(({ id }) => id));
  return [
    ...allSketches(sketches).flatMap(({ node }) => (node === null ? [] : [node])),
    ...allBlocks(sketches).flatMap(({ id, node }) => (inside.has(id) ? [] : [node])),
  ];
}

/** What a step did, for the account a test keeps. */
export interface Done {
  readonly created?: BlockId;
  /** The blocks the author took away, as they were on that device. */
  readonly removed?: readonly Block[];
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
  const sketches = sketchesOf(at);
  const block = step.kind === 'create' ? undefined : choose(allBlocks(sketches), step.block);
  const parent = choose(parentsFor(sketches, block), step.parent);
  if (parent === undefined) return {};
  const place = { parent, index: step.index };
  if (step.kind === 'create') return { created: createBlock(at, place, word).id };
  if (block === undefined) return {};
  if (step.kind === 'move') moveBlock(at, block, place);
  else if (step.kind === 'word') writeWord(at, block, word);
  else if (step.kind === 'type') setType(at, block, step.index > 1 ? 'claim' : 'question');
  else {
    takeAway(at, block);
    return { removed: withInner(block) };
  }
  return {};
}
