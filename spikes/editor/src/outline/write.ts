// From the editor to Loro (M00-11l). Blocks are compared by their IDs, so that whatever a command
// did to the document – it deletes blocks and inserts them elsewhere – becomes a move, a new block or
// a block taken away. Text is written step by step like the prose (section/write.ts), so that a
// letter nobody touched stays the same one for Loro.
import type { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { AttrStep } from '@tiptap/pm/transform';
import { LoroText, type LoroTreeNode, type TreeID } from 'loro-crdt';
import { attributeNames, GONE, isGone, shownAs, type SketchTree, TEXT, textOf } from './tree.ts';

/** Commits with this origin are no undo steps (prose/history.ts). */
const BIRTH = 'sys:birth';
const REPAIR = 'sys:ids';

interface Block {
  readonly item: Node;
  readonly parent: string | undefined;
  /** The block's line and where its text starts in the document. */
  readonly line: Node;
  readonly start: number;
}

/** Documents never change, and the one after a change is the one before the next. */
const known = new WeakMap<Node, ReadonlyMap<string, Block>>();
/** Those in which a block has no ID or another's. */
const unclear = new WeakSet<Node>();

/** The blocks of a document by ID, parents before their children. */
function blocksOf(doc: Node): ReadonlyMap<string, Block> {
  const found = known.get(doc);
  if (found) return found;
  const blocks = new Map<string, Block>();
  const walk = (node: Node, inside: number, parent: string | undefined): void => {
    node.forEach((item, offset) => {
      const line = item.firstChild;
      if (item.type.name !== 'item' || line === null) return;
      const id = String(item.attrs['id']);
      const start = inside + offset + 1;
      if (id === '' || blocks.has(id)) unclear.add(doc);
      blocks.set(id, { item, parent, line, start: start + 1 });
      walk(item, start, id);
    });
  };
  walk(doc, 0, undefined);
  known.set(doc, blocks);
  return blocks;
}

interface Edit {
  readonly from: number;
  readonly deleted: number;
  readonly insert: string;
}

const splitsPair = (text: string, at: number): boolean =>
  /^[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(text.slice(at - 1, at + 1));

const apply = (text: string, edits: readonly Edit[]): string =>
  edits.reduce(
    (now, { from, deleted, insert }) => now.slice(0, from) + insert + now.slice(from + deleted),
    text,
  );

/** The one replacement that makes `after` of `before`, in whole characters. */
function difference(before: string, after: string): Edit {
  const shorter = Math.min(before.length, after.length);
  let from = 0;
  while (from < shorter && before[from] === after[from]) from += 1;
  if (splitsPair(before, from) || splitsPair(after, from)) from -= 1;
  let end = 0;
  while (end < shorter - from && before.at(-1 - end) === after.at(-1 - end)) end += 1;
  if (splitsPair(before, before.length - end) || splitsPair(after, after.length - end)) end -= 1;
  return {
    from,
    deleted: before.length - end - from,
    insert: after.slice(from, after.length - end),
  };
}

interface Range {
  readonly oldStart: number;
  readonly oldEnd: number;
  readonly newStart: number;
  readonly newEnd: number;
}

/** What one step did to a line that stands before and after it, from its back to its front. */
function editsOf(ranges: readonly Range[], old: Block, fresh: Block): Edit[] {
  const [before, after] = [old.line.textContent, fresh.line.textContent];
  // Loro keeps no half of a character and puts U+FFFD in its place.
  if (!before.isWellFormed() || !after.isWellFormed())
    return [difference(before.toWellFormed(), after.toWellFormed())];
  const edits = ranges
    .filter(
      ({ oldStart, oldEnd, newStart, newEnd }) =>
        oldStart >= old.start &&
        oldEnd <= old.start + before.length &&
        newStart >= fresh.start &&
        newEnd <= fresh.start + after.length,
    )
    .map(({ oldStart, oldEnd, newStart, newEnd }) => ({
      from: oldStart - old.start,
      deleted: oldEnd - oldStart,
      insert: after.slice(newStart - fresh.start, newEnd - fresh.start),
    }))
    .toReversed();
  const isWhole = edits.every(
    ({ from, deleted }) => !splitsPair(before, from) && !splitsPair(before, from + deleted),
  );
  return isWhole && apply(before, edits) === after ? edits : [difference(before, after)];
}

/** Every change of a block's text that the transactions made, in their order. */
function textEdits(transactions: readonly Transaction[]): Map<string, Edit[]> {
  const edits = new Map<string, Edit[]>();
  const [first] = transactions;
  if (first === undefined) return edits;
  // A block that a step takes out and a later one puts back is compared with what it was.
  const last = new Map(blocksOf(first.before));
  for (const tr of transactions) {
    tr.steps.forEach((step, index) => {
      // Steps that only set attributes follow each other by the hundred when blocks get their IDs.
      if (step instanceof AttrStep && index < tr.steps.length - 1) return;
      const ranges: Range[] = [];
      step.getMap().forEach((oldStart, oldEnd, newStart, newEnd) => {
        ranges.push({ oldStart, oldEnd, newStart, newEnd });
      });
      for (const [id, block] of blocksOf(tr.docs[index + 1] ?? tr.doc)) {
        const old = last.get(id);
        last.set(id, block);
        const before = old?.line.textContent ?? '';
        if (old?.line === block.line || before === block.line.textContent) continue;
        const made = old
          ? editsOf(ranges, old, block)
          : [{ from: 0, deleted: 0, insert: block.line.textContent.toWellFormed() }];
        edits.set(id, [...(edits.get(id) ?? []), ...made]);
      }
    });
  }
  return edits;
}

/**
 * The children that can stay where they are when the others move: the longest row of them already
 * in order, with the author's own blocks the first to move, so that a sibling another device moves
 * at the same time goes where that device put it.
 */
function staying(
  wanted: readonly TreeID[],
  current: readonly TreeID[],
  isSelected: (node: TreeID) => boolean,
): Set<TreeID> {
  interface Row {
    readonly weight: number;
    readonly node: TreeID;
    readonly before: Row | undefined;
  }
  const heavier = (a: Row | undefined, b: Row | undefined): Row | undefined =>
    (b?.weight ?? 0) > (a?.weight ?? 0) ? b : a;
  const places = new Map(current.map((node, index) => [node, index]));
  // The heaviest row up to each place, as a Fenwick tree: a pasted outline has thousands of blocks.
  const rows: (Row | undefined)[] = [];
  let best: Row | undefined;
  for (const node of wanted) {
    const at = places.get(node);
    if (at === undefined) continue;
    let before: Row | undefined;
    for (let i = at; i > 0; i -= i & -i) before = heavier(before, rows[i]);
    const weight = (before?.weight ?? 0) + (isSelected(node) ? 1 : wanted.length + 1);
    const row = { weight, node, before };
    for (let i = at + 1; i <= current.length; i += i & -i) rows[i] = heavier(rows[i], row);
    best = heavier(best, row);
  }
  const stay = new Set<TreeID>();
  for (; best; best = best.before) stay.add(best.node);
  return stay;
}

/** What a node says; another program may have left it without a text, or with a plain string. */
function saidBy(node: LoroTreeNode): string {
  const value = node.data.get(TEXT);
  return textOf(node)?.toString() ?? (typeof value === 'string' ? value : '');
}

/**
 * Whether the author may make a change: what a newer version keeps in place of a text shows as an
 * empty line, and nobody shall type over it or delete it for that.
 */
export function mayChange({ locked }: SketchTree, tr: Transaction): boolean {
  if (locked.size === 0) return true;
  const [before, after] = [blocksOf(tr.before), blocksOf(tr.doc)];
  return [...locked].every(
    (id) => !before.has(id) || after.get(id)?.line.textContent === before.get(id)?.line.textContent,
  );
}

/**
 * Writes what local transactions did, as one commit. The tree says what the first of them started
 * from.
 */
export function writeSketch(sketch: SketchTree, transactions: readonly Transaction[]): void {
  const { doc, tree } = sketch;
  const [first] = transactions;
  const last = transactions.at(-1);
  if (first === undefined || last === undefined) return;
  const before = blocksOf(first.before);
  const after = blocksOf(last.doc);
  if (unclear.has(last.doc)) throw new Error('a block has no ID of its own');
  const nodes = new Map(sketch.nodes);
  const nodeOf = (id: string): LoroTreeNode => {
    const node = nodes.get(id);
    const found = node === undefined ? undefined : tree.getNodeByID(node);
    if (found === undefined) throw new Error(`no node for block ${id}`);
    return found;
  };

  // Everything that can be wrong is looked for before the first change, or half a command would
  // stay in the document.
  const edited = textEdits(transactions);
  const removed = [...before.keys()].filter((id) => !after.has(id) && nodes.has(id));
  for (const id of [...edited.keys(), ...removed]) {
    const shown = before.get(id)?.line.textContent.toWellFormed();
    if (shown !== undefined && nodes.has(id) && saidBy(nodeOf(id)) !== shown)
      throw new Error('a block does not say what the editor shows');
  }

  // A repair of the editor's own is no step of the author's.
  if (sketch.renamed.length > 0) {
    const renamed = new Set(sketch.renamed);
    for (const [id, node] of nodes) if (renamed.has(node)) nodeOf(id).data.set('id', id);
    doc.commit({ origin: REPAIR });
  }

  // A new block is born hidden, in a commit that is no undo step, and shown by the author's own
  // change. So undo hides it again instead of deleting it with what another device put into it.
  const born = [...after].filter(([id]) => !nodes.has(id));
  if (born.length > 0) {
    for (const [id, { parent }] of born) {
      const node = tree.createNode(parent === undefined ? undefined : nodes.get(parent));
      node.data.set('id', id);
      node.data.set(GONE, true);
      node.data.setContainer(TEXT, new LoroText());
      nodes.set(id, node.id);
    }
    doc.commit({ origin: BIRTH });
  }

  const touched = new Set<string>(born.map(([id]) => id));
  const { from, to } = last.selection;
  const selected = new Set<TreeID>();
  const childrenOf = (blocks: ReadonlyMap<string, Block>): Map<string | undefined, string[]> => {
    const lists = new Map<string | undefined, string[]>([[undefined, []]]);
    for (const [id, { parent }] of blocks) {
      lists.set(id, []);
      lists.get(parent)?.push(id);
    }
    return lists;
  };
  for (const [id, { item, start }] of after) {
    const node = nodes.get(id);
    if (node && start - 2 <= to && start - 2 + item.nodeSize >= from) selected.add(node);
  }
  const lists = childrenOf(before);
  for (const [parent, wanted] of childrenOf(after)) {
    const old = lists.get(parent) ?? [];
    if (old.length === wanted.length && old.every((id, index) => id === wanted[index])) continue;
    if (parent !== undefined) touched.add(parent);
    const above = parent === undefined ? undefined : nodeOf(parent);
    const current = (above ? (above.children() ?? []) : tree.roots()).map(({ id }) => id);
    const wantedNodes = wanted.map((id) => nodeOf(id));
    const stay = staying(
      wantedNodes.map(({ id }) => id),
      current,
      (node) => selected.has(node),
    );
    wantedNodes.forEach((node, index) => {
      if (stay.has(node.id)) return;
      const previous = wantedNodes[index - 1];
      if (previous) node.moveAfter(previous);
      else node.move(above, 0);
    });
  }

  /** The text of a node to write into. */
  const writable = (node: LoroTreeNode): LoroText => {
    const text = textOf(node);
    if (text) return text;
    const said = saidBy(node);
    const made = node.data.setContainer(TEXT, new LoroText());
    made.insert(0, said);
    return made;
  };
  for (const id of removed) {
    const node = nodeOf(id);
    if (saidBy(node) !== '') {
      const text = writable(node);
      text.delete(0, text.length);
    }
    node.data.set(GONE, true);
  }
  for (const [id, edits] of edited) {
    if (!after.has(id)) continue;
    touched.add(id);
    const text = writable(nodeOf(id));
    for (const { from: start, deleted, insert } of edits) {
      if (deleted > 0) text.delete(start, deleted);
      if (insert !== '') text.insert(start, insert);
    }
  }

  for (const [id, { item }] of after) {
    // A block cut and pasted again still has in Loro what it was.
    const old = before.get(id)?.item.attrs;
    for (const name of attributeNames) {
      const value = item.attrs[name] as string | boolean;
      const was = old ? (old[name] as unknown) : shownAs(name, nodeOf(id).data.get(name));
      if (value === was) continue;
      touched.add(id);
      nodeOf(id).data.set(name, value);
    }
  }

  // A block taken away that came to light again is the author's once they change it.
  for (const id of touched) {
    const node = after.has(id) ? nodeOf(id) : undefined;
    if (node && isGone(node)) node.data.delete(GONE);
  }
  doc.commit();
  sketch.nodes = nodes;
  sketch.renamed = [];
}
