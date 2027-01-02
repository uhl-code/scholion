// Two devices with two sections, for the unit tests of sketches, and what these look at.
import { type LoroMap, LoroText, type LoroTreeNode } from 'loro-crdt';
import { type Block, type BlockRef, readSketch, type Sketch } from '../document/sketch.ts';
import { sketchTree } from '../document/trees.ts';
import type { SectionId } from '../schema/section.ts';
import type { TreeNodeId } from '../schema/values.ts';
import { type Device, twoDevices } from './outline-script.ts';
import { createBlock, textOf } from './sketch-script.ts';

const opened: Device[] = [];
/** After each test. */
export const freeDevices = (): void => {
  for (const device of opened.splice(0)) device.free();
};

export interface Start {
  readonly a: Device;
  readonly b: Device;
  /** The sections, and the nodes that hold their blocks. */
  readonly one: SectionId;
  readonly two: SectionId;
  readonly inOne: TreeNodeId;
  readonly inTwo: TreeNodeId;
}

export function start(seed?: number): Start {
  const { a, b, ids } = twoDevices(['One', 'Two'], seed);
  opened.push(a, b);
  const [one, two] = ids as [SectionId, SectionId];
  return { a, b, one, two, inOne: nodeOf(a, one), inTwo: nodeOf(a, two) };
}

export const sketchOf = (at: Device, section: SectionId | null): Sketch => {
  const sketch = readSketch(at.doc, section);
  if (sketch === undefined) throw new Error('no such section');
  return sketch;
};
export function nodeOf(at: Device, section: SectionId | null): TreeNodeId {
  const { node } = sketchOf(at, section);
  if (node === null) throw new Error('a section without a sketch');
  return node;
}
export const shape = (blocks: readonly Block[]): string =>
  blocks
    .map((block) => textOf(block) + (block.children.length > 0 ? `(${shape(block.children)})` : ''))
    .join(', ');
export const shown = (at: Device, section: SectionId | null): string =>
  shape(sketchOf(at, section).blocks);
export const treeNode = (at: Device, node: TreeNodeId): LoroTreeNode => {
  const found = sketchTree(at.doc).getNodeByID(node);
  if (found === undefined) throw new Error('no such node');
  return found;
};
export const data = (at: Device, { node }: BlockRef): LoroMap => treeNode(at, node).data;
/** Blocks with these texts, one after the other. */
export const write = (at: Device, parent: TreeNodeId, ...texts: string[]): BlockRef[] =>
  texts.map((text) => createBlock(at, { parent, index: Infinity }, text));

/** A node with whatever another program could have put into it. */
export const foreign = (
  at: Device,
  parent: TreeNodeId | undefined,
  fields: object,
): LoroTreeNode => {
  const node = sketchTree(at.doc).createNode(parent);
  for (const [name, value] of Object.entries(fields)) node.data.set(name, value as string);
  return node;
};
/** Gives a node a text. */
export const words = (node: LoroTreeNode, text: string): void => {
  node.data.setContainer('text', new LoroText()).insert(0, text);
};

export const failed = (error: object) => ({ ok: false, error });

/** Runs what must be refused, and looks whether anything was written. */
export function refused(at: Device, run: () => unknown): unknown {
  const before = at.doc.opCount();
  const result = run();
  if (at.doc.opCount() !== before) throw new Error('Refused, but something was written');
  return result;
}
