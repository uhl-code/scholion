// The form of a sketch as a Loro tree (M00-11l, ADR-0004): every block is a node, so that indenting
// and moving are moves that Loro merges, and its text is a Loro text in the node's data.
//
//   data: { id: 'blk-…', type?, checked?, collapsed?, gone?: true, text: LoroText }
//
// No device ever deletes a node. A block the author takes away is emptied and marked `gone`, and a
// `gone` block is hidden only while it has neither text nor blocks to show. So what another device
// typed into it, or put under it, at the same time comes to light where the block was.
import type { Node, Schema } from '@tiptap/pm/model';
import {
  type ContainerID,
  type LoroDoc,
  LoroMap,
  LoroText,
  type LoroTree,
  type LoroTreeNode,
  type TreeID,
} from 'loro-crdt';
import { isBlockId } from '../ids.ts';
import { isBlockType } from '../schema.ts';

export const GONE = 'gone';
export const TEXT = 'text';

/** What the editor writes into a block's data beside its text, with what a missing entry means. */
export const ATTRIBUTES = { type: 'thought', checked: false, collapsed: false } as const;
export type Attribute = keyof typeof ATTRIBUTES;
export const attributeNames = Object.keys(ATTRIBUTES) as Attribute[];

/** A block's text; undefined where a newer version keeps something else there. */
export function textOf(node: LoroTreeNode): LoroText | undefined {
  const text = node.data.get(TEXT);
  return text instanceof LoroText ? text : undefined;
}

export const isGone = (node: LoroTreeNode): boolean => node.data.get(GONE) === true;

const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';

/**
 * An ID for a block whose own is malformed or taken, which only a faulty peer writes: made from the
 * node's, so that devices agree on it before anyone has written it.
 */
function standIn(node: TreeID, isTaken: (id: string) => boolean): string {
  // FNV-1a, to spread the few digits of a node's ID; nothing here is a secret.
  let hash = 0x811c9dc5;
  for (const character of node) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 0x01000193) >>> 0;
  }
  // Counting on from there finds a free one after as many tries as there are blocks at most, even if
  // a peer has taken the first thousands on purpose.
  for (let number = hash * 256; ; number = (number + 1) % 32 ** 8) {
    let id = 'blk-';
    for (let place = 7; place >= 0; place -= 1)
      id += ALPHABET.charAt(Math.floor(number / 32 ** place) % 32);
    if (!isTaken(id)) return id;
  }
}

/**
 * How deep blocks stand inside each other on screen. Deeper than an author nests; in a file of a
 * faulty or hostile program, what is deeper stands side by side, or drawing it would overflow.
 */
export const MAX_DEPTH = 100;

/**
 * A node with all below it as Loro hands it over in one call; asking for each node's data by itself
 * takes twenty times as long.
 */
interface Stored {
  readonly id: TreeID;
  readonly meta: Readonly<Record<string, unknown>>;
  readonly children: readonly Stored[];
}

/** A node and all below it, however deep, parents before their children. */
function allFrom(node: Stored): Stored[] {
  const found: Stored[] = [];
  const rest = [node];
  for (let next = rest.pop(); next !== undefined; next = rest.pop()) {
    found.push(next);
    for (const child of next.children.toReversed()) rest.push(child);
  }
  return found;
}

interface Shown {
  readonly node: Stored;
  readonly text: string;
  readonly children: readonly Shown[];
}

/** What the editor shows of a stored attribute; it knows nothing of a newer version's values. */
export const shownAs = (name: Attribute, value: unknown): string | boolean =>
  name === 'type' ? (isBlockType(value) ? value : ATTRIBUTES.type) : value === true;

/** Whether a block keeps something in place of its text that only a newer version can show. */
const isLocked = ({ meta }: Stored): boolean =>
  meta[TEXT] !== undefined && meta[TEXT] !== null && typeof meta[TEXT] !== 'string';

/** A sketch in Loro, and which node of its tree each block is, hidden ones included. */
export class SketchTree {
  readonly doc: LoroDoc;
  readonly tree: LoroTree;
  nodes: ReadonlyMap<string, TreeID> = new Map();
  /** Nodes whose block is shown under another ID than they have; written with the next change. */
  renamed: readonly TreeID[] = [];
  /** Blocks that say something this version cannot show; they stand there empty. */
  locked: ReadonlySet<string> = new Set();

  constructor(doc: LoroDoc, tree: LoroTree) {
    this.doc = doc;
    this.tree = tree;
  }

  textOf(node: TreeID): LoroText | undefined {
    const found = this.tree.getNodeByID(node);
    return found && textOf(found);
  }

  /** The ID of the block whose text this is. */
  blockOf(text: ContainerID): string | undefined {
    const data = this.doc.getContainerById(text)?.parent();
    const id = data instanceof LoroMap ? data.get('id') : undefined;
    const isTheirs = (node: TreeID | undefined): boolean =>
      node !== undefined && this.textOf(node)?.id === text;
    if (typeof id === 'string' && isTheirs(this.nodes.get(id))) return id;
    // A block shown under another ID than it has (`standIn`).
    return [...this.nodes].find(([, node]) => isTheirs(node))?.[0];
  }

  /** Whether a block on screen stays there and says `text`. */
  isStill(node: TreeID, text: string): boolean {
    const found = this.tree.getNodeByID(node);
    return found !== undefined && !isGone(found) && textOf(found)?.toString() === text;
  }

  /** The sketch as the editor shows it. */
  read(schema: Schema): Node {
    const { doc, nodes, renamed, locked } = readSketch(schema, this.tree, this.nodes);
    this.nodes = nodes;
    this.renamed = renamed;
    this.locked = locked;
    return doc;
  }
}

/**
 * Which node each block ID means, hidden ones included. A node keeps the ID it had on this device
 * (`previous`), whatever another device writes later: the caret and the author's next letters go by
 * it. Otherwise the first one to have it keeps it, and a node without one gets a stand-in.
 */
function nameNodes(
  stored: readonly Stored[],
  previous: ReadonlyMap<string, TreeID>,
): Map<string, TreeID> {
  const nodes = new Map<string, TreeID>();
  const held = new Map([...previous].map(([id, node]) => [node, id]));
  const claim = (from: readonly Stored[], idFor: (node: Stored) => unknown): Stored[] =>
    from.filter((node) => {
      const id = idFor(node);
      if (!isBlockId(id) || nodes.has(id)) return true;
      nodes.set(id, node.id);
      return false;
    });
  let rest = claim(stored, ({ id, meta }) =>
    held.get(id) === meta['id'] ? meta['id'] : undefined,
  );
  // A stand-in that a peer now gives to a block of its own.
  rest = claim(rest, ({ id, meta }) =>
    !isBlockId(meta['id']) || nodes.has(meta['id']) ? held.get(id) : undefined,
  );
  rest = claim(rest, ({ meta }) => meta['id']);
  for (const { id } of rest)
    nodes.set(
      standIn(id, (taken) => nodes.has(taken)),
      id,
    );
  return nodes;
}

interface Read {
  readonly doc: Node;
  readonly nodes: ReadonlyMap<string, TreeID>;
  readonly renamed: readonly TreeID[];
  readonly locked: ReadonlySet<string>;
}

function readSketch(schema: Schema, tree: LoroTree, previous: ReadonlyMap<string, TreeID>): Read {
  const hidden: Stored[] = [];
  const show = (node: Stored, children: readonly Shown[]): Shown[] => {
    const text = typeof node.meta[TEXT] === 'string' ? node.meta[TEXT] : '';
    if (node.meta[GONE] !== true || text !== '' || children.length > 0)
      return [{ node, text, children }];
    hidden.push(node);
    return [];
  };
  const read = (node: Stored, depth: number): Shown[] =>
    depth < MAX_DEPTH
      ? show(
          node,
          node.children.flatMap((child) => read(child, depth + 1)),
        )
      : allFrom(node).flatMap((one) => show(one, []));
  const shown = (tree.toJSON() as Stored[]).flatMap((node) => read(node, 1));

  const onScreen: Stored[] = [];
  const list = (blocks: readonly Shown[]): void => {
    for (const { node, children } of blocks) {
      onScreen.push(node);
      list(children);
    }
  };
  list(shown);
  // Those on screen first: they keep an ID that a hidden one has, too.
  const stored = [...onScreen, ...hidden];
  const nodes = nameNodes(stored, previous);
  const names = new Map([...nodes].map(([id, node]) => [node, id]));

  const block = ({ node, text, children }: Shown): Node =>
    schema.node(
      'item',
      {
        id: names.get(node.id) ?? '',
        ...Object.fromEntries(attributeNames.map((key) => [key, shownAs(key, node.meta[key])])),
      },
      [schema.node('line', null, text === '' ? [] : schema.text(text)), ...children.map(block)],
    );
  // The caret needs a block: an empty sketch shows one that Loro learns of with the first edit.
  const blocks =
    shown.length > 0 ? shown.map(block) : [schema.node('item', null, schema.node('line'))];
  return {
    doc: schema.node('doc', null, blocks),
    nodes,
    renamed: stored.filter(({ id, meta }) => names.get(id) !== meta['id']).map(({ id }) => id),
    locked: new Set(onScreen.filter(isLocked).map(({ id }) => names.get(id) ?? '')),
  };
}
