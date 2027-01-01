// Block IDs (data-model.md): a prefix (`blk` in the sketch; in the prose `par`, and others for what
// is numbered, such as `fig`) and 8 characters of lowercase Crockford base32. A plugin gives every
// block one, and a new one where Enter, paste or a copy left a block without an ID or with another
// block's.
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, Selection, type Transaction } from '@tiptap/pm/state';
import { Mapping } from '@tiptap/pm/transform';

export type BlockPrefix = 'blk' | 'par' | 'eqn' | 'fig' | 'tbl' | 'thm';
/** The blocks that have an ID, by the names of their nodes, with what it starts with. */
export type BlockKinds = Readonly<Record<string, BlockPrefix>>;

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

/** A block, with what stands in front of it in the same one. */
export interface Place {
  readonly pos: number;
  readonly node: Node;
  readonly before: Node | null;
}

/** Which blocks get an ID at once, beside those the change made, and what it costs for another. */
export interface Sparing {
  readonly isNeeded: (place: Place, isTouched: boolean) => boolean;
  readonly costOf: (node: Node) => number;
}

/** What IDs may cost that a change gives to blocks it has nothing to do with. */
export const MAX_BESIDE = 50;

/** What `transactions` changed, by its place after them; empty where something was only taken out. */
function changesOf(transactions: readonly Transaction[]): (readonly [from: number, to: number])[] {
  const changes: [number, number][] = [];
  const all = new Mapping(transactions.flatMap(({ mapping }) => mapping.maps));
  all.maps.forEach((map, index) => {
    const rest = all.slice(index + 1);
    map.forEach((_oldStart, _oldEnd, start, end) => {
      changes.push([rest.map(start, -1), rest.map(end, 1)]);
    });
  });
  return changes;
}

/** The content of `parent` with IDs of `give`; what keeps its own stays the same node. */
function named(
  parent: Node,
  inside: number,
  kinds: BlockKinds,
  give: (node: Node, pos: number) => string,
): Node[] {
  const children: Node[] = [];
  parent.forEach((child, offset) => {
    const id: unknown =
      kinds[child.type.name] === undefined ? child.attrs['id'] : give(child, inside + offset);
    const content = named(child, inside + offset + 1, kinds, give);
    const isSame =
      id === child.attrs['id'] && content.every((node, index) => node === child.child(index));
    children.push(isSame ? child : child.type.create({ ...child.attrs, id }, content, child.marks));
  });
  return children;
}

/** IDs for the blocks of `kinds`, which never sit inside inline content. */
export function blockIds(
  random: RandomBytes,
  kinds: BlockKinds = { item: 'blk' },
  /** Transactions after which IDs are repaired. */
  isAnswered: (tr: Transaction) => boolean = () => true,
  /**
   * Whether no node may be left for later, because what stores them finds them by their IDs. Then
   * many get theirs in one step that replaces them.
   */
  isAll = false,
  /** Where giving IDs costs so much that a change does not give them to all. */
  sparing?: Sparing,
): Plugin {
  return new Plugin({
    key: blockIdsKey,
    appendTransaction(transactions, old, state) {
      if (!transactions.some((tr) => tr.docChanged && isAnswered(tr))) return null;
      const places = new Map<string, Place>();
      const twice = new Set<string>();
      const without: Place[] = [];
      state.doc.descendants((node, pos, parent, index) => {
        const prefix = kinds[node.type.name];
        if (prefix !== undefined) {
          const id: unknown = node.attrs['id'];
          const before = index > 0 ? (parent?.child(index - 1) ?? null) : null;
          if (isIdOf(prefix, id) && !places.has(id)) places.set(id, { pos, node, before });
          else {
            without.push({ pos, node, before });
            if (isIdOf(prefix, id)) twice.add(id);
          }
        }
        return !node.inlineContent;
      });
      // A copy pasted in front of its original comes first, but the original keeps the ID.
      const swapped = new Map<number, Place>();
      for (const [id, pos] of originals(twice, old.doc, transactions)) {
        const first = places.get(id);
        const isThere = state.doc.nodeAt(pos)?.attrs['id'] === id;
        if (isThere && first !== undefined && first.pos !== pos) swapped.set(pos, first);
      }
      const changes = without.length > 0 ? changesOf(transactions) : [];
      const isIn = ({ pos, node }: Place): boolean =>
        changes.some(([from, to]) => pos < to && pos + node.nodeSize > from);
      const isMade = ({ pos }: Place): boolean =>
        changes.some(([from, to]) => pos >= from && pos < to);
      let left = MAX_BESIDE;
      const missing = without
        .map((place) => swapped.get(place.pos) ?? place)
        .filter((place) => {
          if (sparing === undefined || isMade(place)) return true;
          if (sparing.isNeeded(place, isIn(place))) return true;
          const cost = left > 0 ? sparing.costOf(place.node) : Infinity;
          if (cost > left) return false;
          left -= cost;
          return true;
        });
      const taken = new Set(places.keys());
      const fresh = (name = ''): string => {
        const prefix = kinds[name] ?? 'blk';
        let id = newId(prefix, random);
        while (taken.has(id)) id = newId(prefix, random);
        taken.add(id);
        return id;
      };
      const tr = state.tr;
      if (isAll && missing.length > MAX_STEPS) {
        const chosen = new Set(missing.map(({ pos }) => pos));
        const content = named(state.doc, 0, kinds, ({ attrs, type }, pos) =>
          chosen.has(pos) ? fresh(type.name) : String(attrs['id']),
        );
        tr.replaceWith(0, state.doc.content.size, content);
        tr.setSelection(Selection.fromJSON(tr.doc, state.selection.toJSON()));
      } else {
        // The rest gets theirs with the next change.
        for (const { pos, node } of missing.slice(0, MAX_AT_ONCE))
          tr.setNodeAttribute(pos, 'id', fresh(node.type.name));
      }
      return tr.docChanged ? tr.setMeta(blockIdsKey, true) : null;
    },
  });
}
