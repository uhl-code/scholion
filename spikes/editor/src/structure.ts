// What a screen reader needs to know about a block's place (accessibility.md, "Sketch editor").
// prosemirror-flat-list has no node for a group of siblings, so each block becomes a list of its
// own (item-view.ts); level, position and set size are computed here for all blocks at once and
// handed to the block views as node decorations, which views also receive when only a sibling
// changed.
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface Place {
  /** 1 for a top-level block. */
  readonly level: number;
  /** 1-based among the blocks of the same parent. */
  readonly position: number;
  readonly siblings: number;
  readonly children: number;
}

const items = (parent: PmNode): PmNode[] => {
  const result: PmNode[] = [];
  parent.forEach((child) => {
    if (child.type.name === 'item') result.push(child);
  });
  return result;
};

export function places(doc: PmNode): { pos: number; node: PmNode; place: Place }[] {
  const result: { pos: number; node: PmNode; place: Place }[] = [];
  const visit = (parent: PmNode, start: number, level: number): void => {
    const siblings = items(parent).length;
    let position = 0;
    parent.forEach((child, offset) => {
      if (child.type.name !== 'item') return;
      position += 1;
      const pos = start + offset;
      result.push({
        pos,
        node: child,
        place: { level, position, siblings, children: items(child).length },
      });
      visit(child, pos + 1, level + 1);
    });
  };
  visit(doc, 0, 1);
  return result;
}

const structureKey = new PluginKey<DecorationSet>('sketchStructure');

const decorate = (doc: PmNode): DecorationSet =>
  DecorationSet.create(
    doc,
    places(doc).map(({ pos, node, place }) =>
      Decoration.node(pos, pos + node.nodeSize, {}, { place }),
    ),
  );

/** Finds the place among a view's outer decorations. */
export function placeOf(decorations: readonly Decoration[]): Place | null {
  for (const decoration of decorations) {
    const place = (decoration.spec as { place?: Place }).place;
    if (place !== undefined) return place;
  }
  return null;
}

export function structurePlugin(): Plugin<DecorationSet> {
  return new Plugin<DecorationSet>({
    key: structureKey,
    state: {
      init: (_config, state) => decorate(state.doc),
      apply: (tr, value) => (tr.docChanged ? decorate(tr.doc) : value),
    },
    props: {
      decorations: (state) => structureKey.getState(state),
    },
  });
}
