// The trees of a project, and what every document sets for them before anything writes.
import type { LoroDoc, LoroTree } from 'loro-crdt';

const TREES = ['outline', 'sketch'] as const;

/**
 * Random bytes at the end of the key that orders a node among its siblings. Without them, what two
 * devices insert at the same place gets the same key. Whoever then inserts something between the two
 * makes Loro move one of them as well, and that move can win over the one with which another device
 * has just put the node somewhere else (M01-01a). Two bytes cost about 8 KB for 1,000
 * nodes in a snapshot, and 14 KB if each was born elsewhere and then moved, as sections are.
 */
const JITTER = 2;

/** Loro keeps this per document, not in the file, so every document that is opened needs it. */
export function configureTrees(doc: LoroDoc): void {
  for (const name of TREES) doc.getTree(name).enableFractionalIndex(JITTER);
}

export const outlineTree = (doc: LoroDoc): LoroTree => doc.getTree('outline');
export const sketchTree = (doc: LoroDoc): LoroTree => doc.getTree('sketch');
