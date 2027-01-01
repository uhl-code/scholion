// Binds a ProseMirror view to a sketch stored as a Loro tree (M00-11l). What every binding needs is
// in ../loro-binding.ts; here is how a change of the tree becomes a transaction.
import type { Node } from '@tiptap/pm/model';
import {
  type EditorState,
  type Plugin,
  PluginKey,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';
import type { LoroEventBatch, TreeID } from 'loro-crdt';
import { blockIds, type RandomBytes } from '../ids.ts';
import { type BindingState, bindingPlugin, type LoroBinding } from '../loro-binding.ts';
import type { Places } from '../undo-steps.ts';
import { findBlock } from '../zoom.ts';
import type { SketchTree } from './tree.ts';
import { mayChange, writeSketch } from './write.ts';

/** The editor has to know nothing about the tree beside the document. */
export const sketchKey = new PluginKey<BindingState<true>>('sketch');

/** What Loro told the editor: not the author's change, and never written back. */
export const isForeign = (tr: Transaction): boolean => tr.getMeta(sketchKey) !== undefined;

/** IDs for blocks the author makes, all at once: the binding finds blocks by them. */
export const sketchIds = (random: RandomBytes): Plugin =>
  blockIds(random, { item: 'blk' }, (tr) => !isForeign(tr), true);

interface Place {
  readonly id: string;
  readonly offset: number;
}

/** The block `position` is in and how far into its text; for the caret to find it again. */
function placeOf(doc: Node, position: number): Place | undefined {
  const $position = doc.resolve(position);
  if (!$position.parent.isTextblock) return undefined;
  return {
    id: String($position.node(-1).attrs['id']),
    offset: $position.parentOffset,
  };
}

/** The position of a place, or undefined where its block is gone. */
export function positionOf(doc: Node, { id, offset }: Place): number | undefined {
  const found = findBlock(doc, id);
  const line = found?.node.firstChild;
  if (!found || !line) return undefined;
  return found.pos + 2 + Math.min(offset, line.content.size);
}

const idOf = (node: Node | null | undefined): unknown => node?.attrs['id'];

/** The end of the last block in front of `position` that `doc` still has. */
function endOfBlockAbove(old: Node, position: number, doc: Node): number | undefined {
  const ends = new Map<unknown, number>();
  doc.descendants((node, pos) => {
    if (node.type.name === 'item')
      ends.set(idOf(node), pos + 2 + (node.firstChild?.content.size ?? 0));
    return node.type.name === 'item';
  });
  let above: number | undefined;
  old.nodesBetween(0, position, (node, pos) => {
    if (node.type.name !== 'item' || pos >= position) return false;
    above = ends.get(idOf(node)) ?? above;
    return true;
  });
  return above;
}

/**
 * Makes `old`, whose content starts at `inside`, say what `fresh` says, and leaves every block
 * alone that is the same in both, so that the page is drawn anew only where something changed.
 */
function patch(tr: Transaction, inside: number, old: Node, fresh: Node): void {
  let from = 0;
  let start = inside;
  while (from < old.childCount && old.maybeChild(from)?.eq(fresh.maybeChild(from) ?? old)) {
    if (from >= fresh.childCount) break;
    start += old.child(from).nodeSize;
    from += 1;
  }
  let [oldEnd, freshEnd] = [old.childCount, fresh.childCount];
  let end = inside + old.content.size;
  while (oldEnd > from && freshEnd > from && old.child(oldEnd - 1).eq(fresh.child(freshEnd - 1))) {
    oldEnd -= 1;
    freshEnd -= 1;
    end -= old.child(oldEnd).nodeSize;
  }
  const [was, is] = [old.maybeChild(from), fresh.maybeChild(from)];
  if (was && is && oldEnd - from === 1 && freshEnd - from === 1 && idOf(was) === idOf(is)) {
    if (was.type.name === 'item') {
      patch(tr, start + 1, was, is);
      if (!was.hasMarkup(is.type, is.attrs)) tr.setNodeMarkup(start, undefined, is.attrs);
      return;
    }
  }
  if (from < oldEnd || from < freshEnd)
    tr.replaceWith(start, end, fresh.content.cut(...rangeOf(fresh, from, freshEnd)));
}

/** Where the children `from` to `to` (exclusive) of a node lie in its content. */
function rangeOf(node: Node, from: number, to: number): [number, number] {
  let [start, size] = [0, 0];
  node.forEach((child, offset, index) => {
    if (index < from) start = offset + child.nodeSize;
    else if (index < to) size += child.nodeSize;
  });
  return [start, start + size];
}

/** Texts of one change that are followed letter by letter. */
const MAX_TEXTS = 20;

/** The transaction for a change of the tree that did not come from this editor. */
function readChange(
  state: EditorState,
  sketch: SketchTree,
  { events }: LoroEventBatch,
): Transaction {
  const { tr, selection } = state;
  const { schema } = state;
  // First the texts, letter by letter, so that the caret goes along inside its block.
  const names = new Map([...sketch.nodes].map(([id, node]) => [node, id]));
  // Whether the tree can say nothing else than these texts.
  let isAll = true;
  // Finding a block takes time in proportion to the sketch. Where many changed, only those with the
  // caret or an end of the selection are worth it.
  const chosen = events.length > MAX_TEXTS && [selection.anchor, selection.head];
  const caretIn = chosen && chosen.map((position) => placeOf(state.doc, position)?.id);
  for (const { path, diff, target } of events) {
    const node = path.at(-2) as TreeID;
    const id = names.get(node);
    if (caretIn && !caretIn.includes(id)) {
      isAll = false;
      continue;
    }
    const start = id === undefined ? undefined : positionOf(tr.doc, { id, offset: 0 });
    // A path alone proves nothing: data of a peer can have a map with the name of another node in it.
    const isText = diff.type === 'text' && start !== undefined;
    if (!isText || sketch.textOf(node)?.id !== target) {
      isAll = false;
      continue;
    }
    let at = start;
    for (const { insert, delete: deleted, retain } of diff.diff) {
      if (insert !== undefined) {
        tr.insert(at, schema.text(insert));
        at += insert.length;
      } else if (deleted !== undefined) tr.delete(at, at + deleted);
      else at += retain;
    }
    isAll &&= sketch.isStill(node, tr.doc.resolve(start).parent.textContent);
  }
  const { anchor, head, empty } = selection;
  const mapped = [anchor, head].map((position) => {
    const isEnd = empty || position === selection.to;
    // At the start of a block the caret stays in front of what another device types there.
    return tr.mapping.map(position, isEnd ? -1 : 1);
  });

  // Then the blocks, wherever the tree says something else.
  const before = tr.doc;
  if (!isAll) patch(tr, 0, before, sketch.read(schema));
  if (tr.docChanged && selection instanceof TextSelection) {
    const [from, to] = mapped.map((position) => {
      const place = placeOf(before, position);
      return (
        (place && positionOf(tr.doc, place)) ??
        endOfBlockAbove(before, position, tr.doc) ??
        TextSelection.atStart(tr.doc).from
      );
    });
    if (from !== undefined && to !== undefined)
      tr.setSelection(TextSelection.create(tr.doc, from, to));
  }
  return tr.setMeta(sketchKey, { told: true }).setMeta('addToHistory', false);
}

/** Where the undo steps find the selection (../undo-steps.ts). */
export const sketchPlaces = (sketch: SketchTree): Places => ({
  inLoro: (state, position) => {
    const place = placeOf(state.doc, position);
    const node = place && sketch.nodes.get(place.id);
    const text = node && sketch.textOf(node);
    return text && { text, offset: Math.min(place.offset, text.length) };
  },
  inEditor: (state, text, offset) => {
    const id = sketch.blockOf(text);
    return id === undefined ? undefined : positionOf(state.doc, { id, offset });
  },
});

export interface SketchSource {
  readonly sketch: SketchTree;
  readonly beforeWrite?: (state: EditorState) => void;
  readonly onBroken?: (error: unknown) => void;
}

export const sketchOf = ({ sketch, beforeWrite, onBroken }: SketchSource): LoroBinding<true> => ({
  key: sketchKey,
  container: sketch.tree,
  init: () => true,
  afterWrite: true,
  read: (state, event) => readChange(state, sketch, event),
  write: (pending) => {
    writeSketch(
      sketch,
      pending.map(({ tr }) => tr),
    );
  },
  mayChange: (tr) => mayChange(sketch, tr),
  beforeWrite,
  onBroken,
});

export const sketchBinding = (source: SketchSource): Plugin => bindingPlugin(sketchOf(source));
