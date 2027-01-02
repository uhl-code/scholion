// A sketch as nested blocks: what the editor, the mirror and exports take. Whatever other devices
// and programs wrote, reading ends, and what can be shown is there (docs/tech/data-model.md).
import { type LoroDoc, type LoroMap, LoroText, type LoroTreeNode, type TreeID } from 'loro-crdt';
import {
  BLOCK_DEFAULTS,
  blockFields,
  type BlockId,
  type BlockValues,
  MAX_DEPTH,
} from '../schema/block.ts';
import type { SectionId } from '../schema/section.ts';
import type { TreeNodeId } from '../schema/values.ts';
import { isLockedText, readFields } from './fields.ts';
import { readRuns, type Run } from './runs.ts';
import { blockIds, type SketchRoots, sketchRoots } from './sketch-nodes.ts';

/** What a change needs to find a block again without a search through the whole work. */
export interface BlockRef {
  /** Its own, or a stand-in where that is missing or belongs to another block. */
  readonly id: BlockId;
  readonly node: TreeNodeId;
}

export interface Block extends BlockRef, BlockValues {
  readonly text: readonly Run[];
  readonly children: readonly Block[];
  /**
   * What this version does not understand. A field has its default here and stays in the document
   * until the author changes it. A block with something else in place of its text (`isLocked`) can be
   * moved, but neither written into nor taken away. Of `formatting` there is more than can be read.
   */
  readonly unreadable: readonly (keyof BlockValues | 'text' | 'formatting')[];
}

export interface Sketch {
  /** The node that holds its blocks; `null` in a damaged document (`ensureSketchRoots`). */
  readonly node: TreeNodeId | null;
  readonly blocks: readonly Block[];
}

export interface Sketches {
  readonly sections: ReadonlyMap<SectionId, Sketch>;
  /** Blocks in no section, and those of sections that are not there. */
  readonly unsorted: Sketch;
}

/** Everything that was sketched, also in sections that are deleted or withdrawn. */
export function readSketches(doc: LoroDoc, ids = blockIds(doc)): Sketches {
  const roots = sketchRoots(doc);
  const read = ([id, nodes]: readonly [SectionId, readonly LoroTreeNode[]]) =>
    [id, readUnder(ids, nodes)] as const;
  return { sections: new Map([...roots.sections].map(read)), unsorted: readUnsorted(ids, roots) };
}

/** The sketch of one section, or of no section (`null`); nothing where there is no such section. */
export function readSketch(
  doc: LoroDoc,
  section: SectionId | null,
  ids = blockIds(doc),
): Sketch | undefined {
  const roots = sketchRoots(doc);
  if (section === null) return readUnsorted(ids, roots);
  const nodes = roots.sections.get(section);
  return nodes && readUnder(ids, nodes);
}

type Ids = ReadonlyMap<TreeID, BlockId>;

const childrenOf = (node: LoroTreeNode): readonly LoroTreeNode[] => node.children() ?? [];

interface Found {
  readonly id: TreeID;
  readonly data: LoroMap;
  /** The block it is shown in. */
  readonly parent: Found | null;
  /** Those in it that are shown, from the last to the first. */
  readonly children: Found[];
}

const readUnsorted = (ids: Ids, { unsorted, loose, homeless }: SketchRoots): Sketch =>
  readUnder(ids, unsorted, [...loose, ...homeless.flatMap(childrenOf)]);

/** The blocks in these nodes, and after them these blocks. */
function readUnder(
  ids: Ids,
  nodes: readonly LoroTreeNode[],
  others: readonly LoroTreeNode[] = [],
): Sketch {
  const top: Found[] = [];
  const found = findBlocks([...nodes.flatMap(childrenOf), ...others]);
  // Backwards, so that the blocks in a block are known before it.
  for (const block of found.toReversed()) {
    if (block.children.length > 0 || saysAnything(block.data)) {
      (block.parent?.children ?? top).push(block);
    }
  }
  const read = ({ id: node, data, children }: Found): Block => {
    const id = ids.get(node);
    if (id === undefined) throw new Error('The IDs are older than the sketch');
    const { value, unreadable } = readFields<BlockValues>(data, blockFields, BLOCK_DEFAULTS);
    const { runs, isWhole } = readText(data.get('text'));
    return {
      ...value,
      id,
      node,
      text: runs,
      children: children.toReversed().map(read),
      unreadable: [
        ...unreadable,
        ...(isLocked(data) ? (['text'] as const) : []),
        ...(isWhole ? [] : (['formatting'] as const)),
      ],
    };
  };
  return { node: nodes[0]?.id ?? null, blocks: top.toReversed().map(read) };
}

/** In document order, each block before those in it, without recursion and to any depth. */
function findBlocks(nodes: readonly LoroTreeNode[]): readonly Found[] {
  interface Visit {
    readonly node: LoroTreeNode;
    readonly parent: Found | null;
    readonly depth: number;
  }
  const found: Found[] = [];
  const next: Visit[] = nodes.toReversed().map((node) => ({ node, parent: null, depth: 1 }));
  for (let at = next.pop(); at !== undefined; at = next.pop()) {
    const { node, parent, depth } = at;
    const block: Found = { id: node.id, data: node.data, parent, children: [] };
    found.push(block);
    // Too deep: shown beside the block it is in.
    const into = depth < MAX_DEPTH ? { parent: block, depth: depth + 1 } : { parent, depth };
    for (const child of (node.children() ?? []).toReversed()) next.push({ node: child, ...into });
  }
  return found;
}

/** A plain string, as another program may write it, is shown, too. */
function readText(text: unknown): ReturnType<typeof readRuns> {
  if (text instanceof LoroText) return readRuns(text);
  const isText = typeof text === 'string' && text !== '';
  return { runs: isText ? [{ text, marks: {}, unknown: {} }] : [], isWhole: true };
}

/** Whether there is something else in place of the text, which a newer version may understand. */
export const isLocked = (data: LoroMap): boolean => isLockedText(data, 'text');

/**
 * Whether a block is shown for its own sake. Nobody deletes its node. One that the author took away,
 * or whose creation was undone, is hidden as long as it has neither words nor blocks to show: what
 * another device typed into it or put into it meanwhile comes to light where it was.
 */
export function saysAnything(data: LoroMap): boolean {
  if (data.get('gone') !== true) return true;
  const text = data.get('text');
  return text instanceof LoroText || typeof text === 'string' ? text.length > 0 : isLocked(data);
}
