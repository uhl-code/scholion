// IDs for a section stored as one Loro text (M00-11k): a new block gets one within the author's own
// change. A change that comes from Loro is never answered with a repair: two devices would both
// write one, and an undo would meet a step nobody made. A block without an ID, or with one that
// another has, gets its own with a later change of the author's: at once where it is touched, and
// otherwise a few with each (M00-11m). A name is part of the mark in which a line says all it says,
// and a file can say a lot of thousands of lines in one mark, which takes a few bytes: to name them
// all because the author typed a letter wrote it anew for each.
import type { Node } from '@tiptap/pm/model';
import type { Plugin } from '@tiptap/pm/state';
import { blockIds, MAX_BESIDE, type RandomBytes, type Sparing } from '../ids.ts';
import { isForeign } from './binding.ts';
import { isOneByName } from './neighbours.ts';

/** The lines in a block, each of which would be written again; without end where one says a lot. */
function costOf(node: Node): number {
  if (node.isTextblock) return node.attrs['weight'] === null ? 1 : Infinity;
  let cost = 0;
  for (const child of node.children) if (cost <= MAX_BESIDE) cost += costOf(child);
  return cost;
}

export const sparing: Sparing = {
  /**
   * A group with the name of another does not need its own where the author types in it, as all its
   * lines would have to say it, but where the two are neighbours now: Loro would read them as one.
   */
  isNeeded: ({ node, before }, isTouched) => {
    const id: unknown = node.attrs['id'];
    return node.isTextblock || id === '' ? isTouched : isOneByName(before, node);
  },
  costOf,
};

export const paragraphIds = (random: RandomBytes): Plugin =>
  blockIds(random, { paragraph: 'par' }, (tr) => !isForeign(tr), true, sparing);
