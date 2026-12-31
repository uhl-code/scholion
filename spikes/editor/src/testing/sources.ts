// The two ways a sketch is stored (../sketch-binding.ts), for tests that both have to pass.
import type { LoroDoc } from 'loro-crdt/web';
import type { SketchSource } from '../sketch-binding.ts';

const SECTION = 'sketch:sec-0000000a';

export type SourceOf = (doc: LoroDoc) => SketchSource;

export const inMap: SourceOf = (doc) => ({ doc, containerId: doc.getMap(SECTION).id });
export const inTree: SourceOf = (doc) => ({ doc, tree: doc.getTree(SECTION) });

export const SOURCES: readonly { readonly name: string; readonly sourceOf: SourceOf }[] = [
  { name: 'loro-prosemirror', sourceOf: inMap },
  { name: 'a Loro tree (M00-11l)', sourceOf: inTree },
];
