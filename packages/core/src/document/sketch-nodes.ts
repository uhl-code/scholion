// The roots of the tree `sketch`: a node for each section, which holds its blocks, and one for the
// blocks not yet placed in a section (docs/tech/data-model.md#sketches-in-loro).
import type { LoroDoc, LoroMap, LoroTreeNode, TreeID } from 'loro-crdt';
import { isId } from '../id.ts';
import type { BlockId } from '../schema/block.ts';
import type { SectionId } from '../schema/section.ts';
import { readMeta, writeMeta } from './meta.ts';
import { idsOf } from './node-ids.ts';
import { outlineNodes, type SectionNode } from './outline-nodes.ts';
import { sketchTree } from './trees.ts';

/** What a node at the top of the tree is, by what it says itself. */
function kindOf(data: LoroMap): 'block' | 'section' | 'unsorted' {
  if (data.get('id') !== undefined || data.get('text') !== undefined) return 'block';
  return isId(data.get('section'), 'sec') ? 'section' : 'unsorted';
}

/** Whether a node is a block, and not one of those that hold the blocks of a section. */
export const isBlock = (node: LoroTreeNode): boolean =>
  node.parent() !== undefined || kindOf(node.data) === 'block';

/**
 * Each list has the node that the document names first. In a damaged document others follow, and
 * their blocks are shown after its blocks.
 */
export interface SketchRoots {
  readonly sections: ReadonlyMap<SectionId, readonly LoroTreeNode[]>;
  /** Those for blocks in no section. */
  readonly unsorted: readonly LoroTreeNode[];
  /** Blocks at the top of the tree, where only the other nodes belong: shown after the unsorted. */
  readonly loose: readonly LoroTreeNode[];
  /** Those of sections that are not there: their blocks are shown last. */
  readonly homeless: readonly LoroTreeNode[];
}

export function sketchRoots(doc: LoroDoc): SketchRoots {
  const sections = new Map<SectionId, LoroTreeNode[]>();
  const namedBy = new Map<unknown, SectionId[]>();
  for (const { id, node } of outlineNodes(doc).sections) {
    sections.set(id, []);
    const named = node.data.get('sketch');
    const others = namedBy.get(named);
    if (others === undefined) namedBy.set(named, [id]);
    else others.push(id);
  }
  const { unsortedRootId } = readMeta(doc).value;
  const unsorted: LoroTreeNode[] = [];
  const homeless: LoroTreeNode[] = [];
  const loose: LoroTreeNode[] = [];
  const add = (list: LoroTreeNode[], node: LoroTreeNode, isNamed: boolean): void => {
    if (isNamed) list.unshift(node);
    else list.push(node);
  };
  for (const node of sketchTree(doc).roots()) {
    if (kindOf(node.data) === 'block') {
      loose.push(node);
      continue;
    }
    // Node and section name each other. Where they do not agree, the section's word counts: of two
    // sections with the same ID one is known under a stand-in, which the node cannot name.
    const says = node.data.get('section');
    const names = namedBy.get(node.id) ?? [];
    const owner = names.find((id) => id === says) ?? names[0];
    const isUnsorted = kindOf(node.data) === 'unsorted';
    if (isUnsorted && (owner === undefined || node.id === unsortedRootId)) {
      add(unsorted, node, node.id === unsortedRootId);
    } else {
      const list = sections.get(owner ?? (says as SectionId));
      add(list ?? homeless, node, owner !== undefined);
    }
  }
  return { sections, unsorted, loose, homeless };
}

/** The node for the blocks of a section, or for those in none. */
export function sketchRoot(doc: LoroDoc, section: SectionId | null): LoroTreeNode | undefined {
  const { sections, unsorted } = sketchRoots(doc);
  return (section === null ? unsorted : sections.get(section))?.[0];
}

/** The section in whose sketch a node stands; none for what is shown among the unsorted blocks. */
export function sectionAround(doc: LoroDoc, node: LoroTreeNode): SectionNode | undefined {
  const top = topOf(node);
  if (isBlock(top)) return undefined;
  for (const [id, roots] of sketchRoots(doc).sections) {
    if (roots.some((root) => root.id === top.id)) return outlineNodes(doc).byId.get(id);
  }
  return undefined;
}

/** The node at the top of the tree that a node stands under. */
export function topOf(node: LoroTreeNode): LoroTreeNode {
  let top = node;
  for (let up = node.parent(); up !== undefined; up = up.parent()) top = up;
  return top;
}

/** Puts all blocks at the top of the tree, where none belongs, where they are shown already. */
export function adoptLoose(doc: LoroDoc): void {
  ensureSketchRoots(doc);
  const { unsorted, loose } = sketchRoots(doc);
  for (const { id } of loose) sketchTree(doc).move(id, unsorted.at(-1)?.id);
}

/**
 * Makes the nodes that are missing, for blocks in no section and for every section, and lets each
 * section and its node name each other. The caller commits with an origin that undo leaves out, as
 * for the hidden nodes of the outline.
 */
export function ensureSketchRoots(doc: LoroDoc): void {
  const { sections, unsorted } = sketchRoots(doc);
  const tree = sketchTree(doc);
  writeMeta(doc, { unsortedRootId: (unsorted[0] ?? tree.createNode()).id });
  const { byId } = outlineNodes(doc);
  for (const [section, [found]] of sections) {
    const node = found ?? makeSketchRoot(doc, section);
    const data = byId.get(section)?.node.data;
    if (data !== undefined && data.get('sketch') !== node.id) data.set('sketch', node.id);
    if (node.data.get('section') !== section) node.data.set('section', section);
  }
}

/** The node for the blocks of a section; the caller names it in the section's data. */
export function makeSketchRoot(doc: LoroDoc, section: SectionId): LoroTreeNode {
  const node = sketchTree(doc).createNode();
  node.data.set('section', section);
  return node;
}

/**
 * Under which ID each block of the project is known here, those that are taken away included. It
 * looks at every block, so whoever reads or writes one sketch after the other keeps it.
 */
export function blockIds(doc: LoroDoc): ReadonlyMap<TreeID, BlockId> {
  return idsOf(doc, 'blk', sketchTree(doc).getNodes().filter(isBlock));
}
