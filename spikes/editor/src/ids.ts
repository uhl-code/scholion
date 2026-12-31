// Block IDs (data-model.md): a prefix (`blk` in the sketch, `par` in the prose) and 8 characters of
// lowercase Crockford base32. A plugin gives every block one, and a new one where Enter, paste or a
// copy left a block without an ID or with another block's.
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, Selection, type Transaction } from '@tiptap/pm/state';

export type BlockPrefix = 'blk' | 'par';

const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
const SUFFIX = /^[0-9a-hjkmnp-tv-z]{8}$/;

/** Fills an array with random bytes; the spike passes `crypto.getRandomValues`. */
export type RandomBytes = (bytes: Uint8Array<ArrayBuffer>) => Uint8Array;

export function newId(prefix: BlockPrefix, random: RandomBytes): string {
  const bytes = random(new Uint8Array(8));
  let id = `${prefix}-`;
  for (const byte of bytes) id += ALPHABET.charAt(byte % 32);
  return id;
}

export const isIdOf = (prefix: BlockPrefix, value: unknown): value is string =>
  typeof value === 'string' &&
  value.startsWith(`${prefix}-`) &&
  SUFFIX.test(value.slice(prefix.length + 1));

export const newBlockId = (random: RandomBytes): string => newId('blk', random);
export const isBlockId = (value: unknown): value is string => isIdOf('blk', value);

/** Marks the transactions in which the plugin gives out IDs. */
export const blockIdsKey = new PluginKey('blockIds');

/** IDs given out at once: each is a step that costs time in proportion to the document. */
const MAX_AT_ONCE = 500;

/** More than these in one step, where all have to get theirs at once. */
const MAX_STEPS = 50;

/** Where the nodes with one of `ids` that `old` had are after `transactions`. */
function originals(
  ids: ReadonlySet<string>,
  old: Node,
  transactions: readonly Transaction[],
): Map<string, number> {
  const places = new Map<string, number>();
  if (ids.size === 0) return places;
  old.descendants((node, pos) => {
    const id: unknown = node.attrs['id'];
    if (typeof id === 'string' && ids.has(id) && !places.has(id))
      places.set(
        id,
        transactions.reduce((now, { mapping }) => mapping.map(now), pos),
      );
    return !node.inlineContent;
  });
  return places;
}

/** The content of `parent` with IDs of `give`; what keeps its own stays the same node. */
function named(
  parent: Node,
  inside: number,
  nodeName: string,
  give: (node: Node, pos: number) => string,
): Node[] {
  const children: Node[] = [];
  parent.forEach((child, offset) => {
    if (child.type.name !== nodeName) {
      children.push(child);
      return;
    }
    const id = give(child, inside + offset);
    const content = named(child, inside + offset + 1, nodeName, give);
    const isSame =
      id === child.attrs['id'] && content.every((node, index) => node === child.child(index));
    children.push(isSame ? child : child.type.create({ ...child.attrs, id }, content, child.marks));
  });
  return children;
}

/** IDs with `prefix` for the nodes named `nodeName`, which never sit inside inline content. */
export function blockIds(
  random: RandomBytes,
  nodeName = 'item',
  prefix: BlockPrefix = 'blk',
  /** Transactions after which IDs are repaired. */
  isAnswered: (tr: Transaction) => boolean = () => true,
  /**
   * Whether no node may be left for later, because what stores them finds them by their IDs. Then
   * many get theirs in one step that replaces them.
   */
  isAll = false,
): Plugin {
  return new Plugin({
    key: blockIdsKey,
    appendTransaction(transactions, old, state) {
      if (!transactions.some((tr) => tr.docChanged && isAnswered(tr))) return null;
      const places = new Map<string, number>();
      const twice = new Set<string>();
      let missing: number[] = [];
      state.doc.descendants((node, pos) => {
        if (node.type.name === nodeName) {
          const id: unknown = node.attrs['id'];
          if (isIdOf(prefix, id) && !places.has(id)) places.set(id, pos);
          else {
            missing.push(pos);
            if (isIdOf(prefix, id)) twice.add(id);
          }
        }
        return !node.inlineContent;
      });
      // A copy pasted in front of its original comes first, but the original keeps the ID.
      const swapped = new Map<number, number>();
      for (const [id, pos] of originals(twice, old.doc, transactions)) {
        const first = places.get(id);
        const isThere = state.doc.nodeAt(pos)?.attrs['id'] === id;
        if (isThere && first !== undefined && first !== pos) swapped.set(pos, first);
      }
      missing = missing.map((pos) => swapped.get(pos) ?? pos);
      const taken = new Set(places.keys());
      const fresh = (): string => {
        let id = newId(prefix, random);
        while (taken.has(id)) id = newId(prefix, random);
        taken.add(id);
        return id;
      };
      const tr = state.tr;
      if (isAll && missing.length > MAX_STEPS) {
        const without = new Set(missing);
        const content = named(state.doc, 0, nodeName, ({ attrs }, pos) =>
          without.has(pos) ? fresh() : String(attrs['id']),
        );
        tr.replaceWith(0, state.doc.content.size, content);
        tr.setSelection(Selection.fromJSON(tr.doc, state.selection.toJSON()));
      } else {
        // The rest gets theirs with the next change.
        for (const pos of missing.slice(0, MAX_AT_ONCE)) tr.setNodeAttribute(pos, 'id', fresh());
      }
      return tr.docChanged ? tr.setMeta(blockIdsKey, true) : null;
    },
  });
}
