// The blocks of a section as lines of its text (M00-11m, ADR-0004). Loro keeps them flat: every
// block with words of its own – a paragraph, a heading, a caption, a whole block of code – is one
// line, and the line feed in front of it says what it is and where it stands:
//
//   { id: 'par-…', type?: 'figure', …attributes, in?: [{ type: 'blockquote', id }, …] }
//
// `in` names what the line stands in, from the outside to the inside. A list item and a table cell
// are one entry each, with the list or the table around them, so that every row of lines makes a
// valid document, whatever two devices did to it at the same time. Lines next to each other that
// name the same thing stand in the same one; items next to each other of one type are one list. What
// a group says of itself, such as a theorem its kind, every line in it repeats; the first one counts.
//
// The editor shows them nested, as its commands, the browser and screen readers want them. Here is
// the way from one to the other, and how places in the two belong together.
import type { Node, Schema } from '@tiptap/pm/model';
import type { Value } from 'loro-crdt/web';
import { isHandy, type Span, spanOf } from './grid.ts';

export type Attributes = Record<string, Value>;

/**
 * Whether a value has fields. Loro makes one called `__proto__` the prototype, so that what is in it
 * could be read here, but is not there when the value is written: such a value has none.
 */
export const isRecord = (value: unknown): value is Attributes =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value) as object | null);

const isString = (value: unknown): value is string => typeof value === 'string';

/** Blocks with words of their own beside the paragraph, and what each must say of itself. */
const LINES = new Map<unknown, readonly string[]>([
  ['minorHeading', []],
  ['codeBlock', ['language']],
  ['displayMath', []],
  ['figure', ['image', 'alt']],
]);

/** What stands in a line's `in`; anything else is shown as a group of a kind not known. */
export const LISTS: readonly unknown[] = ['bulletList', 'orderedList'];
export const TABLE = 'table';
const GROUPS = new Map<unknown, readonly string[]>([
  ['blockquote', []],
  ['theorem', ['kind']],
]);
const UNKNOWN = 'unknownGroup';
const CELL = ['id', 'row', 'cell', 'header', 'colspan', 'rowspan'];
const isDrawn = (type: string): boolean =>
  LISTS.includes(type) || type === TABLE || GROUPS.has(type);

/** Far deeper than anyone nests, and little enough for drawing by recursion. */
export const MAX_DEPTH = 24;
const nameOf = (from: Attributes): string => (isString(from['id']) ? from['id'] : '');

/**
 * What a block says of itself. One of another form than this version's is carried as it is, and not
 * drawn (blocks.ts).
 */
const pick = (from: Attributes, names: readonly string[]): Attributes =>
  Object.fromEntries(
    names.map((name) => {
      const value = from[name] ?? '';
      return [name, isShallow(value) ? value : ''];
    }),
  );

/** Little enough for everything that walks a value by recursion. */
const MAX_NESTING = 32;
/** The characters and values in an entry of `in`. Every line in the group says it again. */
const MAX_ENTRY = 5000;
/** The same for all that a line says, if it is to be written again for a name alone (ids.ts). */
const MAX_LINE = 500;
const sizes = new WeakMap<object, number>();

/**
 * How much there is in a value, without end if it is nested too deep. One mark can say the same of
 * thousands of lines, and Loro hands out one object for them all: it is measured once.
 */
export function sizeOf(value: Value, depth = MAX_NESTING): number {
  if (typeof value === 'string') return 1 + value.length;
  if (typeof value !== 'object' || value === null) return 1;
  if (depth === 0) return Infinity;
  const known = depth === MAX_NESTING ? sizes.get(value) : undefined;
  if (known !== undefined) return known;
  let size = 1;
  for (const inner of Object.values(value) as Value[]) size += sizeOf(inner, depth - 1);
  if (depth === MAX_NESTING) sizes.set(value, size);
  return size;
}

export const isShallow = (value: Value): boolean => sizeOf(value) < Infinity;

/** Whether two values are the same. Loro gives the keys of a map in any order. */
export function isSame(a: Value | undefined, b: Value | undefined): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const [left, right] = [Object.entries(a) as [string, Value][], new Map(Object.entries(b))];
  return (
    left.length === right.size &&
    left.every(([key, value]) => right.has(key) && isSame(value, right.get(key)))
  );
}

/** What a newer version says of a group or a cell beside what this one knows; it stays with it. */
function more(own: Attributes, known: readonly string[]): Attributes | null {
  const rest = Object.entries(own).filter(([name]) => name !== 'type' && !known.includes(name));
  return rest.length > 0 ? Object.fromEntries(rest) : null;
}

const weights = new WeakMap<object, number>();

/**
 * How much there is in an entry of `in`. What every version writes counts the same whether it is
 * there or not: an entry that can be read can still be read once it has a name.
 */
function weightOf(entry: Value): number {
  if (!isRecord(entry)) return sizeOf(entry);
  let weight = weights.get(entry);
  if (weight === undefined) {
    const known = ['type', 'kind', ...CELL];
    weight = known.reduce((sum, name) => sum + Math.max(sizeOf(entry[name] ?? ''), 20), 0);
    for (const [name, value] of Object.entries(entry))
      if (!known.includes(name)) weight += sizeOf(value);
    weights.set(entry, weight);
  }
  return weight;
}

const pathOf = (value: Attributes): Value[] =>
  Array.isArray(value['in'])
    ? value['in'].slice(0, MAX_DEPTH).map((entry) => (weightOf(entry) <= MAX_ENTRY ? entry : null))
    : [];

/** Whether an entry says which group it means; lines that do not each stand in one of their own. */
function isNamed(entry: Value): boolean {
  if (!isRecord(entry) || !isString(entry['type']) || !isDrawn(entry['type'])) return true;
  const names = entry['type'] === TABLE ? ['id', 'row', 'cell'] : ['id'];
  return names.every((name) => isString(entry[name]) && entry[name] !== '');
}

/** Whether two lines stand in the same place, so that text can go from one to the other. */
export function isSameIn(a: Attributes, b: Attributes): boolean {
  const path = pathOf(a);
  return path.every(isNamed) && isSame(path, pathOf(b));
}

/** A line's own block. One of a newer version's is shown as a paragraph, with its words. */
export function lineNode(schema: Schema, value: Attributes, content: readonly Node[] = []): Node {
  const type = isString(value['type']) ? value['type'] : '';
  const names = LINES.get(type);
  const isKnown = names !== undefined && schema.nodes[type] !== undefined;
  const size = sizeOf(value);
  const weight = size > MAX_LINE ? size : null;
  const attrs = { id: nameOf(value), ...pick(value, isKnown ? names : []), weight };
  return schema.node(isKnown ? type : 'paragraph', attrs, content);
}

export interface Line {
  readonly value: Attributes;
  readonly content: readonly Node[];
}

interface Entered extends Line {
  readonly path: readonly Value[];
}

/** Splits lines into rows of neighbours that stand in the same one. */
function rows(lines: readonly Entered[], isOne: (a: Entered, b: Entered) => boolean): Entered[][] {
  const found: Entered[][] = [];
  for (const line of lines) {
    const last = found.at(-1);
    const previous = last?.at(-1);
    if (last && previous && isOne(previous, line)) last.push(line);
    else found.push([line]);
  }
  return found;
}

const spansOf = (table: Node): Span[][] =>
  table.children.map((row) =>
    row.children.map(({ attrs }) => [Number(attrs['colspan']), Number(attrs['rowspan'])]),
  );

/** What a group that is no list and no table says in `in`. */
function groupEntry({ type, attrs }: Node): Value {
  if (type.name === UNKNOWN) return attrs['raw'] as Value;
  const { more: rest, ...known } = attrs;
  return { ...(rest as Attributes | null), type: type.name, ...known };
}

const heights = new WeakMap<Node, number>();

/** How many groups stand inside each other at most; without end where one is too large. */
function heightOf(node: Node): number {
  if (node.isTextblock) return 0;
  let height = heights.get(node);
  if (height === undefined) {
    const { name } = node.type;
    // A list and its item are one entry of `in`, and so are a table, its row and its cell.
    const isPart = ['doc', 'listItem', 'tableRow', 'tableCell', 'tableHeader'].includes(name);
    height = node.children.reduce((most, child) => Math.max(most, heightOf(child)), 0);
    if (!isPart) height += 1;
    if (name === TABLE && !isHandy(spansOf(node))) height = Infinity;
    if (GROUPS.has(name) && weightOf(groupEntry(node)) > MAX_ENTRY) height = Infinity;
    heights.set(node, height);
  }
  return height;
}

/** Whether a document can be read again as it is; what is not would fall apart when opened. */
export const isReadable = (doc: Node): boolean => heightOf(doc) <= MAX_DEPTH;

/** The blocks that lines make inside `depth` others. */
function nest(schema: Schema, lines: readonly Entered[], depth: number): Node[] {
  const entry = ({ path }: Entered): Value | undefined => path[depth];
  const field = (line: Entered, name: string): Value | undefined => {
    const value = entry(line);
    return isRecord(value) ? value[name] : undefined;
  };
  /** Named, and the same; what has no name yet stands alone. */
  const shares = (a: Entered, b: Entered, name: string): boolean =>
    field(a, name) === field(b, name) && isString(field(a, name)) && field(a, name) !== '';
  const name = ([line]: readonly Entered[], key: string): string => {
    const value = line && field(line, key);
    return isString(value) ? value : '';
  };
  const rest = ([line]: readonly Entered[], known: readonly string[]): Attributes | null => {
    const value = line && entry(line);
    return isRecord(value) ? more(value, known) : null;
  };
  const inside = (part: readonly Entered[]): Node[] => nest(schema, part, depth + 1);
  /** Groups this version cannot show as what they are. */
  const unknown = (part: readonly Entered[]): Node[] =>
    schema.nodes[UNKNOWN] === undefined
      ? inside(part)
      : rows(part, (a, b) => isSame(entry(a), entry(b))).map((group) =>
          schema.node(UNKNOWN, { raw: group[0] && entry(group[0]) }, inside(group)),
        );
  const isKnown = (type: Value | undefined): type is string =>
    isString(type) && schema.nodes[type] !== undefined;

  return rows(lines, (a, b) => {
    const type = field(a, 'type');
    if (entry(a) === undefined || type !== field(b, 'type')) return false;
    if (!isKnown(type) || !isDrawn(type)) return isSame(entry(a), entry(b));
    return LISTS.includes(type) || shares(a, b, 'id');
  }).flatMap((group): Node[] => {
    const [first] = group;
    if (first === undefined) return [];
    const own = entry(first);
    if (own === undefined)
      return group.map(({ value, content }) => lineNode(schema, value, content));
    const type = field(first, 'type');
    if (isRecord(own) && isKnown(type) && isDrawn(type)) {
      if (LISTS.includes(type)) {
        const items = rows(group, (a, b) => shares(a, b, 'id')).map((item) =>
          schema.node('listItem', { id: name(item, 'id'), more: rest(item, ['id']) }, inside(item)),
        );
        return [schema.node(type, null, items)];
      }
      if (type === TABLE) {
        const cells = rows(group, (a, b) => shares(a, b, 'row')).map((row) =>
          rows(row, (a, b) => shares(a, b, 'cell')),
        );
        const span = ([line]: readonly Entered[], key: string): number =>
          spanOf(line && field(line, key));
        const spans = cells.map((row) =>
          row.map((cell): Span => [span(cell, 'colspan'), span(cell, 'rowspan')]),
        );
        // Before anything in it is read: tables in tables would be read twice on every level.
        if (!isHandy(spans)) return unknown(group);
        const tableRows = cells.map((row) =>
          schema.node(
            'tableRow',
            { id: name(row[0] ?? [], 'row') },
            row.map((cell) => {
              const attrs = {
                id: name(cell, 'cell'),
                colspan: span(cell, 'colspan'),
                rowspan: span(cell, 'rowspan'),
                more: rest(cell, CELL),
              };
              const isHeader = cell[0] !== undefined && field(cell[0], 'header') === true;
              return schema.node(isHeader ? 'tableHeader' : 'tableCell', attrs, inside(cell));
            }),
          ),
        );
        return [schema.node(TABLE, { id: name(group, 'id') }, tableRows)];
      }
      const names = GROUPS.get(type) ?? [];
      const attrs = { id: nameOf(own), ...pick(own, names), more: rest(group, ['id', ...names]) };
      return [schema.node(type, attrs, inside(group))];
    }
    return unknown(group);
  });
}

/** The blocks of a section. */
export const blocksOf = (schema: Schema, lines: readonly Line[]): Node[] =>
  nest(
    schema,
    lines.map((line) => ({ ...line, path: pathOf(line.value) })),
    0,
  );

/** What a line alone would say once the editor has read it, whatever Loro has of it. */
export function shownValue(schema: Schema, value: Attributes): Attributes {
  const doc = schema.node('doc', null, blocksOf(schema, [{ value, content: [] }]));
  let position = 0;
  for (let node = doc.firstChild; node && !node.isTextblock; node = node.firstChild) position += 1;
  return lineValue(doc, position);
}

/** What a line feed says of the block that starts at `position`. */
export function lineValue(doc: Node, position: number): Attributes {
  const $position = doc.resolve(position);
  const block = $position.nodeAfter;
  if (!block?.isTextblock) throw new Error('no line starts here');
  const path: Value[] = [];
  for (let depth = 1; depth <= $position.depth; depth += 1) {
    const { type, attrs } = $position.node(depth);
    if (LISTS.includes(type.name)) {
      depth += 1;
      const { id, more: rest } = $position.node(depth).attrs as Record<string, Value>;
      path.push({ ...(rest as Attributes | null), type: type.name, id: id ?? '' });
    } else if (type.name === TABLE) {
      const [row, cell] = [$position.node(depth + 1), $position.node(depth + 2)];
      depth += 2;
      const { id, colspan, rowspan, more: rest } = cell.attrs as Record<string, Value>;
      path.push({
        ...(rest as Attributes | null),
        type: TABLE,
        id: String(attrs['id']),
        row: String(row.attrs['id']),
        cell: id ?? '',
        ...(cell.type.name === 'tableHeader' ? { header: true } : {}),
        ...(colspan === 1 ? {} : { colspan: colspan ?? 1 }),
        ...(rowspan === 1 ? {} : { rowspan: rowspan ?? 1 }),
      });
    } else path.push(groupEntry($position.node(depth)));
  }
  // How much the line said when it was read, for ids.ts and cost.ts alone.
  const own: Attributes = { ...block.attrs };
  delete own['weight'];
  return {
    ...own,
    ...(block.type.name === 'paragraph' ? {} : { type: block.type.name }),
    ...(path.length > 0 ? { in: path } : {}),
  };
}

const counted = new WeakMap<Node, number>();

/** How many characters a block takes in the text, line feeds included. */
export function lengthOf(node: Node): number {
  if (node.isTextblock) return 1 + node.content.size;
  let length = counted.get(node);
  if (length === undefined) {
    length = node.children.reduce((sum, child) => sum + lengthOf(child), 0);
    counted.set(node, length);
  }
  return length;
}

function lengthBefore(node: Node, position: number): number {
  if (node.isTextblock) return position;
  let [length, start] = [0, 0];
  for (const child of node.children) {
    if (position <= start) break;
    const inside = position - start - 1;
    if (inside > child.content.size) length += lengthOf(child);
    else return length + (child.isTextblock ? 1 : 0) + lengthBefore(child, inside);
    start += child.nodeSize;
  }
  return length;
}

/** How many characters of the text stand in front of a position; `bare` as in text.ts. */
export const offsetAt = (doc: Node, position: number, bare = false): number =>
  Math.max(0, lengthBefore(doc, position) - (bare ? 1 : 0));

function placeIn(node: Node, offset: number): number {
  if (node.isTextblock) return Math.max(0, Math.min(offset, node.content.size));
  let [left, start] = [offset, 0];
  for (const [index, child] of node.children.entries()) {
    const length = lengthOf(child);
    if (left <= length || index === node.childCount - 1)
      return start + 1 + placeIn(child, child.isTextblock ? left - 1 : left);
    left -= length;
    start += child.nodeSize;
  }
  return 0;
}

/** The position inside a block with words that has `offset` characters in front of it. */
export const positionAt = (doc: Node, offset: number, bare = false): number =>
  placeIn(doc, offset + (bare ? 1 : 0));
