// The blocks of editor.md beside the paragraph, for a section stored as one Loro text (M00-11m): run-in
// headings, code, display formulas and figures as lines of their own, and lists, quotes, theorems and
// tables around lines. Drawn plainly: numbering, KaTeX, images and the table's tools are M02's.
//
// Every line holds whatever any line can. Two devices that make a paragraph a code block and put a
// citation into it at the same time have to end with something the schema allows.
import { getSchema, Node as Extension, type NodeConfig } from '@tiptap/core';
import { keymap } from '@tiptap/pm/keymap';
import type { Node, NodeType, ResolvedPos, Schema } from '@tiptap/pm/model';
import { liftListItem, sinkListItem, splitListItem } from '@tiptap/pm/schema-list';
import {
  type Command,
  EditorState,
  Plugin,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';
import { fixTables } from '@tiptap/pm/tables';
import {
  type BlockKinds,
  blockIds,
  blockIdsKey,
  type BlockPrefix,
  isIdOf,
  type RandomBytes,
} from '../ids.ts';
import { Mapping } from '@tiptap/pm/transform';
import { isForeign } from './binding.ts';
import { changesOf } from './changes.ts';
import { isAffordable } from './cost.ts';
import { sparing } from './ids.ts';
import { isReadable } from './lines.ts';
import { isOneInLoro } from './neighbours.ts';
import { sectionExtensions, WEIGHT } from './schema.ts';

/** Prefixes as in data-model.md, where everything without one of its own is a block of the prose. */
const KINDS = {
  paragraph: 'par',
  minorHeading: 'par',
  codeBlock: 'par',
  displayMath: 'eqn',
  figure: 'fig',
  listItem: 'par',
  blockquote: 'par',
  theorem: 'thm',
  table: 'tbl',
  tableRow: 'par',
  tableCell: 'par',
  tableHeader: 'par',
} as const satisfies BlockKinds;

const idAttribute = (prefix: BlockPrefix) => ({
  default: '',
  parseHTML: (element: HTMLElement) => {
    const id = element.getAttribute('data-block-id');
    return isIdOf(prefix, id) ? id : '';
  },
  renderHTML: ({ id }: Record<string, unknown>) => ({ 'data-block-id': String(id) }),
});

const textAttribute = (name: string) => ({
  default: '',
  parseHTML: (element: HTMLElement) => element.getAttribute(`data-${name}`) ?? '',
  renderHTML: ({ [name]: value }: Record<string, unknown>) =>
    typeof value === 'string' ? { [`data-${name}`]: value } : {},
});

const spanAttribute = (name: 'colspan' | 'rowspan') => ({
  default: 1,
  parseHTML: (element: HTMLElement) =>
    Math.min(Math.max(Number.parseInt(element.getAttribute(name) ?? '1', 10) || 1, 1), 100),
});

/** Held for lines.ts, and never drawn or taken from a paste. */
const KEPT = { default: null, rendered: false, parseHTML: () => null };

const block = (
  name: keyof typeof KINDS,
  tag: string,
  content: string,
  attributes: readonly string[] = [],
  more: Partial<NodeConfig> = {},
): Extension =>
  Extension.create({
    name,
    group: 'block',
    content,
    addAttributes: () => ({
      id: idAttribute(KINDS[name]),
      ...(content === 'block+' ? { more: KEPT } : {}),
      ...(content === 'inline*' ? WEIGHT : {}),
      ...Object.fromEntries(attributes.map((attribute) => [attribute, textAttribute(attribute)])),
    }),
    parseHTML: () => [{ tag }],
    renderHTML: ({ HTMLAttributes }) => [
      tag.replace(/\[.*/, ''),
      tag.includes('[') ? { ...HTMLAttributes, [tag.replace(/.*\[|\]/g, '')]: '' } : HTMLAttributes,
      0,
    ],
    ...more,
  });

const list = (name: 'bulletList' | 'orderedList', tag: string): Extension =>
  Extension.create({
    name,
    group: 'block',
    content: 'listItem+',
    parseHTML: () => [{ tag }],
    renderHTML: () => [tag, 0],
  });

/** Tiptap asks every extension about every node. */
const role = (name: string, tableRole: string): Partial<NodeConfig> => ({
  extendNodeSchema: (extension) => (extension.name === name ? { tableRole } : {}),
});

const cell = (name: 'tableCell' | 'tableHeader', tag: string): Extension =>
  block(name, tag, 'block+', [], {
    group: '',
    isolating: true,
    addAttributes: () => ({
      id: idAttribute(KINDS[name]),
      colspan: spanAttribute('colspan'),
      rowspan: spanAttribute('rowspan'),
      more: KEPT,
      colwidth: KEPT,
    }),
    ...role(name, name === 'tableCell' ? 'cell' : 'header_cell'),
  });

export const blockExtensions = [
  Extension.create({ name: 'doc', topNode: true, content: 'block+' }),
  ...sectionExtensions.filter(({ name }) => name !== 'doc' && name !== 'paragraph'),
  block('paragraph', 'p', 'inline*'),
  block('minorHeading', 'h6', 'inline*', [], { defining: true }),
  block('codeBlock', 'pre', 'inline*', ['language'], { code: true, defining: true }),
  block('displayMath', 'div[data-math]', 'inline*', [], { code: true, defining: true }),
  block('figure', 'figure', 'inline*', ['image', 'alt'], { defining: true }),
  list('bulletList', 'ul'),
  list('orderedList', 'ol'),
  block('listItem', 'li', 'block+', [], { group: '', defining: true }),
  block('blockquote', 'blockquote', 'block+', [], { defining: true }),
  block('theorem', 'section[data-theorem]', 'block+', ['kind'], { defining: true }),
  block('table', 'table', 'tableRow+', [], { isolating: true, ...role('table', 'table') }),
  block('tableRow', 'tr', '(tableCell | tableHeader)*', [], {
    group: '',
    ...role('tableRow', 'row'),
  }),
  cell('tableCell', 'td'),
  cell('tableHeader', 'th'),
  // What a newer version puts around lines: its words are shown, and it stays in Loro as it is.
  Extension.create({
    name: 'unknownGroup',
    group: 'block',
    content: 'block+',
    addAttributes: () => ({ raw: KEPT }),
    renderHTML: () => ['div', { class: 'prose-unknown-group' }, 0],
  }),
];

export const blockSchema = (): Schema => getSchema(blockExtensions);

/** Joins what a change put next to each other and Loro does not keep apart. */
function joinNeighbours(tr: Transaction): Transaction {
  const places: number[] = [];
  tr.doc.descendants((node, pos, parent, index) => {
    if (node.isTextblock) return false;
    if (isOneInLoro(node, parent?.maybeChild(index + 1))) places.push(pos + node.nodeSize);
    return true;
  });
  // From the back: joining two moves everything behind them. What ends the one and what starts the
  // other are neighbours from then on, too.
  for (let place of places.sort((a, b) => b - a))
    for (let $place = tr.doc.resolve(place); isOneInLoro($place.nodeBefore, $place.nodeAfter);) {
      tr.join(place);
      place -= 1;
      $place = tr.doc.resolve(place);
    }
  return tr;
}

/**
 * Takes out rows without a cell, which merged cells leave behind, and tables without a row: no line
 * says that they exist. The cells that reach through such a row get shorter by it.
 */
function dropEmptyRows(tr: Transaction): Transaction {
  const isEmpty = ({ childCount }: Node): boolean => childCount === 0;
  const tables: { readonly table: Node; readonly pos: number }[] = [];
  tr.doc.descendants((table, pos) => {
    if (table.type.name === 'table' && table.children.some(isEmpty)) tables.push({ table, pos });
    return !table.isTextblock;
  });
  const start = tr.mapping.maps.length;
  const drop = (pos: number, { nodeSize }: Node): void => {
    const moved = tr.mapping.slice(start);
    tr.delete(moved.map(pos), moved.map(pos + nodeSize));
  };
  for (const { table, pos } of tables.reverse()) {
    if (table.children.every(isEmpty)) {
      drop(pos, table);
      continue;
    }
    const empty = table.children.flatMap((row, index) => (isEmpty(row) ? [index] : []));
    table.forEach((row, rowOffset, index) => {
      row.forEach((cellNode, cellOffset) => {
        const span = Number(cellNode.attrs['rowspan']);
        const gone = empty.filter((other) => other > index && other < index + span).length;
        const at = tr.mapping.slice(start).map(pos + 1 + rowOffset + 1 + cellOffset);
        if (gone > 0) tr.setNodeAttribute(at, 'rowspan', span - gone);
      });
    });
    table.forEach((row, rowOffset) => {
      if (isEmpty(row)) drop(pos + 1 + rowOffset, row);
    });
  }
  return tr;
}

const isLocal = (tr: Transaction): boolean => tr.docChanged && !isForeign(tr);

/** A line that became a heading still says all it said, which the new block does not know. */
function keepWeights(tr: Transaction, made: readonly Transaction[]): Transaction {
  const maps = made.flatMap(({ mapping }) => mapping.maps);
  let passed = 0;
  for (const one of made) {
    passed += one.mapping.maps.length;
    for (const { pos, old } of changesOf(one).lines) {
      const weight: unknown = old === undefined ? null : one.before.nodeAt(old)?.attrs['weight'];
      if (typeof weight !== 'number') continue;
      const now = new Mapping(maps.slice(passed)).map(pos);
      const node = tr.doc.nodeAt(now);
      if (node?.isTextblock && node.attrs['weight'] === null)
        tr.setNodeAttribute(now, 'weight', weight);
    }
  }
  return tr;
}

/** What has to follow changes, or the editor would show something else than Loro has. */
const followed = (tr: Transaction, made: readonly Transaction[]): Transaction =>
  joinNeighbours(dropEmptyRows(keepWeights(tr, made)));

/**
 * What the editor has to put right after a change of the author's, before it is written. Never after
 * another device's, or both would do it every time. Two authors at work in the same table still fill
 * its gaps twice (ADR-0004, limit 1 of M00-11m).
 */
export const blockPlugins = (random: RandomBytes): Plugin[] => [
  // Refused instead of put right: what reading would make of it is not what the author wanted.
  new Plugin({
    filterTransaction: (tr) =>
      !isLocal(tr) ||
      // Names are in what was counted for the change that needs them.
      Boolean(tr.getMeta(blockIdsKey)) ||
      (isReadable(tr.doc) &&
        isAffordable(tr) &&
        isAffordable(followed(EditorState.create({ doc: tr.doc }).tr, [tr]))),
  }),
  new Plugin({
    appendTransaction: (transactions, _old, state) => {
      if (!transactions.some(isLocal)) return null;
      const tr = followed(state.tr, transactions);
      return tr.docChanged ? tr : null;
    },
  }),
  // Left out where it would write too much: a grid with gaps is shown as well.
  new Plugin({
    appendTransaction: (transactions, old, state) =>
      transactions.some(isLocal) ? fixTables(state, old) : null,
  }),
  blockIds(random, KINDS, isLocal, true, sparing),
];

/** The keys that lists need beside Tiptap's own. */
export function blockKeys(): Plugin {
  const onItem =
    (command: (item: NodeType) => Command): Command =>
    (state, dispatch, view) => {
      const item = state.schema.nodes['listItem'];
      return item !== undefined && command(item)(state, dispatch, view);
    };
  return keymap({
    Enter: onItem((item) => splitListItem(item)),
    Tab: onItem(sinkListItem),
    'Shift-Tab': onItem(liftListItem),
  });
}

/** The rounds in which a grid is put in order; each leaves fewer gaps. */
const MAX_ROUNDS = 8;

/** The innermost table around a position. */
function tableAround($position: ResolvedPos): Node | undefined {
  for (let depth = $position.depth; depth > 0; depth -= 1)
    if ($position.node(depth).type.name === 'table') return $position.node(depth);
  return undefined;
}

/**
 * A command for tables that first fills the gaps two devices left in the grid, within the same
 * change. The commands of prosemirror-tables need a whole one: on another they put a row into a row.
 * They throw, too, where the selection reaches out of the table.
 */
export const onWholeGrid =
  (command: Command): Command =>
  (state, dispatch, view) => {
    const { $from, $to } = state.selection;
    if (tableAround($from) === undefined || tableAround($from) !== tableAround($to)) return false;
    let { tr } = state;
    let fixed = state;
    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      const fix = fixTables(fixed);
      if (fix === undefined) break;
      for (const step of fix.steps) tr = tr.step(step);
      fixed = EditorState.create({ doc: tr.doc, selection: tr.selection });
    }
    if (!tr.docChanged) return command(state, dispatch, view);
    return command(
      fixed,
      dispatch &&
        ((made) => {
          for (const step of made.steps) tr.step(step);
          const { anchor, head } = made.selection;
          dispatch(
            tr.setSelection(TextSelection.between(tr.doc.resolve(anchor), tr.doc.resolve(head))),
          );
        }),
    );
  };
