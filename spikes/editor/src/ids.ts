// Block IDs (data-model.md): `blk-` and 8 characters of lowercase Crockford base32. A plugin gives
// every sketch block one, and a new one where Enter, paste or a copy left a block without an ID or
// with another block's.
import { Plugin, PluginKey } from '@tiptap/pm/state';

const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
const ID = /^blk-[0-9a-hjkmnp-tv-z]{8}$/;

/** Fills an array with random bytes; the spike passes `crypto.getRandomValues`. */
export type RandomBytes = (bytes: Uint8Array<ArrayBuffer>) => Uint8Array;

export function newBlockId(random: RandomBytes): string {
  const bytes = random(new Uint8Array(8));
  let id = 'blk-';
  for (const byte of bytes) id += ALPHABET.charAt(byte % 32);
  return id;
}

export const isBlockId = (value: unknown): value is string =>
  typeof value === 'string' && ID.test(value);

export const blockIdsKey = new PluginKey('sketchBlockIds');

export function blockIds(random: RandomBytes): Plugin {
  return new Plugin({
    key: blockIdsKey,
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((tr) => tr.docChanged)) return null;
      const seen = new Set<string>();
      const tr = state.tr;
      state.doc.descendants((node, pos) => {
        if (node.type.name !== 'item') return true;
        const id: unknown = node.attrs['id'];
        if (isBlockId(id) && !seen.has(id)) seen.add(id);
        else {
          let fresh = newBlockId(random);
          while (seen.has(fresh)) fresh = newBlockId(random);
          seen.add(fresh);
          tr.setNodeAttribute(pos, 'id', fresh);
        }
        return true;
      });
      return tr.docChanged ? tr : null;
    },
  });
}
