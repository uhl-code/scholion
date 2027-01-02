// Where blocks go when the author moves, indents or takes them out, one or many at once. Whether it
// can be done is asked first (`checkMove`, `checkIndent`) and writes nothing, so that no change stops
// halfway (docs/tech/data-model.md#commands).
import type { LoroDoc, LoroTree, LoroTreeNode, TreeID } from 'loro-crdt';
import { failure, type Result, success } from '../result.ts';
import { MAX_DEPTH } from '../schema/block.ts';
import {
  type BlockPlace,
  depthOf,
  findBlock,
  findParent,
  showsAnything,
  type SketchFailure,
} from './sketch-changes.ts';
import { sketchRoots } from './sketch-nodes.ts';
import type { BlockRef } from './sketch.ts';
import { sketchTree } from './trees.ts';

/** Blocks that are changed together: in the order of the page, and none inside another one. */
export type Selection = readonly LoroTreeNode[];

type Checked = Result<null, SketchFailure>;

/**
 * In whatever order the blocks are given. A block that is in another one of them goes along with it,
 * and one that another device has taken away meanwhile is left out.
 */
export function selectBlocks(
  doc: LoroDoc,
  blocks: readonly BlockRef[],
): Result<Selection, SketchFailure> {
  const nodes = new Map<TreeID, LoroTreeNode>();
  for (const { node } of blocks) {
    const found = findBlock(doc, node);
    if (!found.ok) return found;
    nodes.set(node, found.value);
  }
  const outermost = [...nodes.values()].filter(
    (node) => !isUnder(node.parent(), nodes) && showsAnything(node),
  );
  return success(inOrder(doc, outermost));
}

/** By the places on the way from the top, and the sections by their place in the outline. */
function inOrder(doc: LoroDoc, nodes: Selection): Selection {
  if (nodes.length < 2) return nodes;
  const { sections, unsorted, loose, homeless } = sketchRoots(doc);
  const tops = new Map(
    [...sections.values(), unsorted, loose, homeless].flat().map(({ id }, at) => [id, at]),
  );
  const lists = new Map<TreeID, ReadonlyMap<TreeID, number>>();
  const placeIn = (parent: LoroTreeNode, node: TreeID): number => {
    let list = lists.get(parent.id);
    if (list === undefined) {
      list = new Map((parent.children() ?? []).map(({ id }, at) => [id, at]));
      lists.set(parent.id, list);
    }
    return list.get(node) ?? 0;
  };
  const wayTo = (node: LoroTreeNode): readonly number[] => {
    const way: number[] = [];
    let at = node;
    for (let up = at.parent(); up !== undefined; up = up.parent()) {
      way.push(placeIn(up, at.id));
      at = up;
    }
    return [...way, tops.get(at.id) ?? 0].toReversed();
  };
  return nodes
    .map((node) => ({ node, way: wayTo(node) }))
    .toSorted((one, two) => {
      const at = one.way.findIndex((place, level) => place !== two.way[level]);
      return (one.way[at] ?? 0) - (two.way[at] ?? 0);
    })
    .map(({ node }) => node);
}

/** Whether blocks can go into a node. */
export function checkMove(doc: LoroDoc, selection: Selection, parent: TreeID): Checked {
  const into = findParent(doc, parent);
  if (!into.ok) return into;
  if (isUnder(into.value, new Set(selection.map(({ id }) => id)))) {
    return failure({ code: 'inside-itself' });
  }
  const depth = depthOf(into.value) + 1;
  // What a faulty program nested too deep can still be moved, as long as it goes no deeper.
  const isTooDeep = selection.some(
    (node) => depth > depthOf(node) && depth + heightOf(node) > MAX_DEPTH,
  );
  return isTooDeep ? failure({ code: 'too-deep' }) : success(null);
}

/**
 * Moves blocks with all in them to a place, one behind the other. The place is counted without them
 * and without hidden blocks; whatever is too large is the end.
 */
export function moveAll(doc: LoroDoc, selection: Selection, { parent, index }: BlockPlace): void {
  const sketch = new Arrangement(doc);
  const moving = new Set(selection.map(({ id }) => id));
  const others = sketch.shownIn(parent).filter((id) => !moving.has(id));
  sketch.moveInFrontOf([...moving], parent, others[Math.max(Math.trunc(index), 0)]);
}

/** Whether `indentAll` would nest no block deeper than blocks are shown. */
export function checkIndent(doc: LoroDoc, selection: Selection): Checked {
  const sketch = new Arrangement(doc);
  const moving = new Set(selection.map(({ id }) => id));
  const isTooDeep = selection.some(
    (node) =>
      depthOf(node) + 1 + heightOf(node) > MAX_DEPTH && sketch.above(node.id, moving) !== undefined,
  );
  return isTooDeep ? failure({ code: 'too-deep' }) : success(null);
}

/**
 * Each block goes to the end of the one above it that is not selected itself, and opens it. The
 * first in its place has none and stays.
 */
export function indentAll(doc: LoroDoc, selection: Selection): void {
  const sketch = new Arrangement(doc);
  const moving = new Set(selection.map(({ id }) => id));
  for (const { id } of selection) {
    const above = sketch.above(id, moving);
    if (above === undefined) continue;
    sketch.move(id, above, undefined);
    sketch.open(above);
  }
}

/**
 * Each block goes behind the one it is in. What followed it there goes into it, so that no line
 * changes its place on the page, and no block gets deeper. Blocks at the top of a sketch stay.
 */
export function outdentAll(doc: LoroDoc, selection: Selection): void {
  const sketch = new Arrangement(doc);
  // From the last one on, so that the blocks behind each have found their place already and none
  // is moved over and over again.
  for (const { id } of selection.toReversed()) {
    const parent = sketch.parentOf(id);
    const into = parent && sketch.parentOf(parent);
    if (parent === undefined || into === undefined) continue;
    const siblings = sketch.shownIn(parent);
    const followers = siblings.slice(siblings.indexOf(id) + 1);
    for (const follower of followers) sketch.move(follower, id, undefined);
    if (followers.length > 0) sketch.open(id);
    const around = sketch.allIn(into);
    sketch.move(id, into, around[around.indexOf(parent) + 1]);
  }
}

/** The blocks in a block take its place, in front of it. */
export function unwrap(doc: LoroDoc, { node }: BlockRef): void {
  const sketch = new Arrangement(doc);
  const parent = sketch.parentOf(node);
  if (parent !== undefined) sketch.moveInFrontOf(sketch.shownIn(node), parent, node);
}

/**
 * Moves blocks and remembers what is where. Asking Loro each time takes seconds for a thousand
 * blocks.
 */
class Arrangement {
  readonly #tree: LoroTree;
  readonly #children = new Map<TreeID, TreeID[]>();
  readonly #parents = new Map<TreeID, TreeID | undefined>();
  readonly #shown = new Map<TreeID, boolean>();

  constructor(doc: LoroDoc) {
    this.#tree = sketchTree(doc);
  }

  #node(id: TreeID): LoroTreeNode {
    const node = this.#tree.getNodeByID(id);
    if (node === undefined) throw new Error('No such node in the sketch');
    return node;
  }

  /** Hidden ones included. */
  allIn(parent: TreeID): readonly TreeID[] {
    return this.#listOf(parent);
  }

  #listOf(parent: TreeID): TreeID[] {
    const known = this.#children.get(parent);
    if (known !== undefined) return known;
    const list = (this.#node(parent).children() ?? []).map(({ id }) => id);
    this.#children.set(parent, list);
    return list;
  }

  shownIn(parent: TreeID): readonly TreeID[] {
    return this.#listOf(parent).filter((id) => this.#isShown(id));
  }

  #isShown(id: TreeID): boolean {
    const isShown = this.#shown.get(id) ?? showsAnything(this.#node(id));
    this.#shown.set(id, isShown);
    return isShown;
  }

  parentOf(id: TreeID): TreeID | undefined {
    if (!this.#parents.has(id)) this.#parents.set(id, this.#node(id).parent()?.id);
    return this.#parents.get(id);
  }

  /** The nearest block above in the same place that is shown and not one of these. */
  above(id: TreeID, except: ReadonlySet<TreeID>): TreeID | undefined {
    const parent = this.parentOf(id);
    if (parent === undefined) return undefined;
    const siblings = this.#listOf(parent);
    return siblings
      .slice(0, siblings.indexOf(id))
      .findLast((other) => !except.has(other) && this.#isShown(other));
  }

  open(id: TreeID): void {
    const { data } = this.#node(id);
    if (data.get('collapsed') === true) data.set('collapsed', false);
  }

  /** From the last to the first, so that one that is in its place already does not move. */
  moveInFrontOf(ids: readonly TreeID[], parent: TreeID, before: TreeID | undefined): void {
    let next = before;
    for (const id of ids.toReversed()) {
      this.move(id, parent, next);
      next = id;
    }
  }

  /** In front of `before`, or to the end. */
  move(id: TreeID, parent: TreeID, before: TreeID | undefined): void {
    const from = this.parentOf(id);
    const list = this.#listOf(parent);
    const others = from === parent ? list.filter((other) => other !== id) : list;
    const to = before === undefined ? others.length : others.indexOf(before);
    if (to < 0) throw new Error('No such place in the sketch');
    if (from === parent) {
      const at = list.indexOf(id);
      // Hidden blocks between the old and the new place make no difference to the author.
      const between = others.slice(Math.min(at, to), Math.max(at, to));
      if (!between.some((other) => this.#isShown(other))) return;
    }
    this.#tree.move(id, parent, to);
    if (from !== undefined)
      this.#children.set(
        from,
        this.#listOf(from).filter((other) => other !== id),
      );
    this.#children.set(parent, others.toSpliced(to, 0, id));
    this.#parents.set(id, parent);
  }
}

/** Whether a block is this one or somewhere in it. */
export const isInside = (doc: LoroDoc, block: BlockRef, outer: BlockRef): boolean =>
  isUnder(sketchTree(doc).getNodeByID(block.node), new Set([outer.node]));

/** Whether a node is one of these or under one of them. */
function isUnder(
  node: LoroTreeNode | undefined,
  nodes: { readonly has: (node: TreeID) => boolean },
): boolean {
  for (let up = node; up !== undefined; up = up.parent()) if (nodes.has(up.id)) return true;
  return false;
}

/** How many levels are below a block, hidden ones included. */
function heightOf(node: LoroTreeNode): number {
  let height = -1;
  for (let level = [node]; level.length > 0; height++) {
    level = level.flatMap((at) => at.children() ?? []);
  }
  return height;
}
