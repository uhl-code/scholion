// The nodes of the outline's tree: which are sections, which are the two hidden ones, and under
// which ID each section is known here. Anything may stand in the tree, because other devices and
// other programs write it too, so nothing is taken for granted (docs/tech/data-model.md).
import type { LoroDoc, LoroTreeNode } from 'loro-crdt';
import { isId } from '../id.ts';
import { SECTION_TEXTS, type SectionId } from '../schema/section.ts';
import { readTexts } from './fields.ts';
import { readMeta, writeMeta } from './meta.ts';
import { idsOf } from './node-ids.ts';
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
    'sec',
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

/**
 * A node says itself that it is hidden. One with the ID of a section, or with words, is a section all
 * the same: otherwise nobody would ever see these.
 */
function hiddenKind({ data }: LoroTreeNode): Hidden | undefined {
  const hidden = HIDDEN.find((name) => name === data.get('kind'));
  if (hidden === undefined || isId(data.get('id'), 'sec')) return undefined;
  const { texts, unreadable } = readTexts(data, SECTION_TEXTS);
  const saysAnything = unreadable.length > 0 || SECTION_TEXTS.some((field) => texts[field] !== '');
  return saysAnything ? undefined : hidden;
}

/** Whether a withdrawn section may have others in it: a quick look, without the order and the IDs. */
export const hasStranded = (doc: LoroDoc): boolean =>
  outlineTree(doc)
    .getNodes()
    .some(
      (node) =>
        hiddenKind(node) === 'nursery' &&
        node.children()?.some((section) => (section.children()?.length ?? 0) > 0),
    );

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
