// Block IDs (data-model.md): a prefix (`blk` in the sketch, `par` in the prose) and 8 characters of
// lowercase Crockford base32. A plugin gives every block one, and a new one where Enter, paste or a
// copy left a block without an ID or with another block's.
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';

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

/** IDs with `prefix` for the nodes named `nodeName`, which never sit inside inline content. */
export function blockIds(
  random: RandomBytes,
  nodeName = 'item',
  prefix: BlockPrefix = 'blk',
  /** Transactions after which IDs are repaired. */
  isAnswered: (tr: Transaction) => boolean = () => true,
): Plugin {
  return new Plugin({
    key: blockIdsKey,
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((tr) => tr.docChanged && isAnswered(tr))) return null;
      const seen = new Set<string>();
      const tr = state.tr;
      state.doc.descendants((node, pos) => {
        if (node.type.name === nodeName) {
          const id: unknown = node.attrs['id'];
          if (isIdOf(prefix, id) && !seen.has(id)) seen.add(id);
          // The rest gets theirs with the next change.
          else if (tr.steps.length < MAX_AT_ONCE) {
            let fresh = newId(prefix, random);
            while (seen.has(fresh)) fresh = newId(prefix, random);
            seen.add(fresh);
            tr.setNodeAttribute(pos, 'id', fresh);
          }
        }
        return !node.inlineContent;
      });
      return tr.docChanged ? tr.setMeta(blockIdsKey, true) : null;
    },
  });
}
