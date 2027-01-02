// The nodes of the outline's tree: which are sections, which are the two hidden ones, and under
// which ID each section is known here. Anything may stand in the tree, because other devices and
// other programs write it too, so nothing is taken for granted (docs/tech/data-model.md).
import type { LoroDoc, LoroTreeNode, TreeID } from 'loro-crdt';
import type { Environment } from '../environment.ts';
import { createId, isId } from '../id.ts';
import type { SectionId } from '../schema/section.ts';
import { readMeta, writeMeta } from './meta.ts';
import { outlineTree } from './trees.ts';

/** Deleted sections wait under the one, new ones are born under the other. */
export type Hidden = 'trash' | 'nursery';
const HIDDEN = ['trash', 'nursery'] as const satisfies readonly Hidden[];
const HIDDEN_ROOT = { trash: 'trashRootId', nursery: 'nurseryRootId' } as const;

/** A section where it stands. */
export interface SectionNode {
  readonly node: LoroTreeNode;
  /** The one in its data, or a stand-in where that is missing or belongs to another section. */
  readonly id: SectionId;
  readonly area: 'outline' | Hidden;
  /** The section it is in; none at the top of its area. */
  readonly parent: SectionNode | null;
  /** How many sections it is in. */
  readonly level: number;
}

export interface OutlineNodes {
  /** In document order, each section before those in it. */
  readonly sections: readonly SectionNode[];
  readonly byId: ReadonlyMap<SectionId, SectionNode>;
  /** The hidden nodes there are: one of each, unless the document was damaged. */
  readonly hidden: Readonly<Record<Hidden, readonly LoroTreeNode[]>>;
}

/** Finds every section, without recursion: another device can nest them as deep as it likes. */
export function outlineNodes(doc: LoroDoc): OutlineNodes {
  interface Found extends Omit<SectionNode, 'id' | 'parent'> {
    readonly parent: Found | null;
  }
  const hidden: Record<Hidden, LoroTreeNode[]> = { trash: [], nursery: [] };
  const found: Found[] = [];
  const next: Found[] = [];
  const visitLater = (nodes: readonly LoroTreeNode[], at: Omit<Found, 'node'>): void => {
    for (const node of nodes.toReversed()) next.push({ node, ...at });
  };
  visitLater(outlineTree(doc).roots(), { area: 'outline', parent: null, level: 0 });
  for (let at = next.pop(); at !== undefined; at = next.pop()) {
    const children = at.node.children() ?? [];
    const kind = hiddenKind(at.node);
    if (kind === undefined) {
      found.push(at);
      visitLater(children, { area: at.area, parent: at, level: at.level + 1 });
    } else {
      hidden[kind].push(at.node);
      visitLater(children, { area: kind, parent: null, level: 0 });
    }
  }

  const ids = idsOf(
    doc,
    found.map(({ node }) => node),
  );
  const sections = new Map<Found, SectionNode>();
  for (const at of found) {
    const id = ids.get(at.node.id);
    if (id === undefined) throw new Error('A section was given no ID');
    const parent = at.parent === null ? null : (sections.get(at.parent) ?? null);
    sections.set(at, { ...at, id, parent });
  }
  const inOrder = [...sections.values()];
  return {
    sections: inOrder,
    byId: new Map(inOrder.map((section) => [section.id, section])),
    hidden,
  };
}

/** A node says itself that it is hidden. One with the ID of a section is a section all the same. */
function hiddenKind(node: LoroTreeNode): Hidden | undefined {
  const kind = node.data.get('kind');
  return isId(node.data.get('id'), 'sec') ? undefined : HIDDEN.find((name) => name === kind);
}

/**
 * The ID of every node. Of several nodes with the same one the oldest keeps it, so that a copy never
 * takes a section's identity away. The stand-in for the others comes from the node alone, so every
 * device finds the same.
 */
function idsOf(doc: LoroDoc, nodes: readonly LoroTreeNode[]): ReadonlyMap<TreeID, SectionId> {
  const age = byAge(doc);
  const owners = new Map<SectionId, TreeID>();
  const others: TreeID[] = [];
  for (const { id: node, data } of nodes) {
    const id = data.get('id');
    const owner = isId(id, 'sec') ? owners.get(id) : undefined;
    if (!isId(id, 'sec') || (owner !== undefined && age(owner, node) < 0)) {
      others.push(node);
    } else {
      owners.set(id, node);
      if (owner !== undefined) others.push(owner);
    }
  }
  for (const node of others.sort(age)) {
    const id = createId('sec', { randomBytes: bytesFrom(node) }, (taken) => owners.has(taken));
    owners.set(id, node);
  }
  return new Map([...owners].map(([id, node]) => [node, id]));
}

/** Orders nodes by when they were made, the same on every device. */
function byAge(doc: LoroDoc): (a: TreeID, b: TreeID) => number {
  const madeAt = (id: TreeID): { lamport: number; peer: bigint; counter: number } => {
    const [counter, peer] = id.split('@') as [string, `${number}`];
    const change = lamportOf(doc, peer, Number(counter));
    return { lamport: change, peer: BigInt(peer), counter: Number(counter) };
  };
  return (first, second) => {
    const [a, b] = [madeAt(first), madeAt(second)];
    if (a.lamport !== b.lamport) return a.lamport - b.lamport;
    return a.peer === b.peer ? a.counter - b.counter : a.peer < b.peer ? -1 : 1;
  };
}

/** Lamport time of an operation; what is older than the history that is left comes first. */
function lamportOf(doc: LoroDoc, peer: `${number}`, counter: number): number {
  try {
    const change = doc.getChangeAt({ peer, counter });
    return change.lamport + counter - change.counter;
  } catch {
    return -1;
  }
}

/** Bytes that follow from a text (FNV-1a, 64 bits), for stand-ins: not for anything secret. */
function bytesFrom(text: string): Environment['randomBytes'] {
  let hash = 0xcbf29ce484222325n;
  const mix = (value: number): void => {
    hash = BigInt.asUintN(64, (hash ^ BigInt(value)) * 0x100000001b3n);
  };
  for (let index = 0; index < text.length; index++) mix(text.charCodeAt(index));
  return (length) =>
    Uint8Array.from({ length }, (_, index) => {
      mix(index);
      return Number(hash >> 56n);
    });
}

/** The hidden node to put sections under: the one `meta` names, or else the first there is. */
export function hiddenNode(
  doc: LoroDoc,
  kind: Hidden,
  { hidden }: OutlineNodes,
): LoroTreeNode | undefined {
  const named = readMeta(doc).value[HIDDEN_ROOT[kind]];
  return hidden[kind].find(({ id }) => id === named) ?? hidden[kind][0];
}

/**
 * Makes the two hidden nodes, or what is missing of them in a damaged document, and puts them back
 * to the top if they are not there. The caller commits with an origin that undo leaves out: undoing
 * the birth of such a node would delete it with every section another device has put under it.
 */
export function ensureHiddenNodes(doc: LoroDoc): void {
  const tree = outlineTree(doc);
  for (const kind of HIDDEN) {
    let node = hiddenNode(doc, kind, outlineNodes(doc));
    if (node === undefined) {
      node = tree.createNode();
      node.data.set('kind', kind);
    } else if (node.parent() !== undefined) {
      tree.move(node.id, undefined, tree.roots().length);
    }
    writeMeta(doc, { [HIDDEN_ROOT[kind]]: node.id });
  }
}
