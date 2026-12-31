// Paragraph IDs for a section stored as one Loro text (M00-11k): a new paragraph gets one within the
// author's own change. A change that comes from Loro is never answered with a repair: two devices
// would both write one, and an undo would meet a step nobody made. A paragraph without an ID, or
// with one that another has, gets its own with the next local change.
import type { Plugin } from '@tiptap/pm/state';
import { blockIds, type RandomBytes } from '../ids.ts';
import { isForeign } from './binding.ts';

export const paragraphIds = (random: RandomBytes): Plugin =>
  blockIds(random, 'paragraph', 'par', (tr) => !isForeign(tr));
