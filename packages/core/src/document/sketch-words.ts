// What Enter in the middle of a block and Backspace at its start do to its words: they go to another
// block with their formatting, also with such as this version does not know.
import { type LoroDoc, LoroText } from 'loro-crdt';
import { failure, type Result } from '../result.ts';
import { readRuns } from './runs.ts';
import { blockWords, findBlock, type SketchFailure } from './sketch-changes.ts';
import type { BlockRef } from './sketch.ts';

/**
 * What a block says, if that can be carried to another one. Where there is more formatting than can
 * be read, some of it would be lost on the way.
 */
export function movableWords(doc: LoroDoc, block: BlockRef): Result<string, SketchFailure> {
  const words = blockWords(doc, block);
  const found = findBlock(doc, block.node);
  const text = found.ok ? found.value.data.get('text') : undefined;
  return text instanceof LoroText && !readRuns(text).isWhole
    ? failure({ code: 'locked', id: block.id })
    : words;
}

/** Moves the first `count` characters of a text to the end of another one. */
export function carryWords(from: LoroText, count: number, to: LoroText): void {
  if (count === 0) return;
  const words = from.sliceDelta(0, count);
  to.applyDelta(to.length === 0 ? words : [{ retain: to.length }, ...words]);
  from.delete(0, count);
}
