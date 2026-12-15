// A Yjs project document as plain data in the shape the Loro document has (M00-10b), so that the
// two can be compared: maps as objects, lists as arrays, ProseMirror nodes as
// `{ nodeName, attributes, children }`, the outline as a tree of section records, a text as its
// string, or as its runs where any carries a mark. What the two CRDTs encode differently becomes
// what it means: an anchor the offset it resolves to, a deleted sentence's anchor and a snapshot
// record's version a placeholder.
import * as Y from 'yjs';

export type Shape =
  | null
  | boolean
  | number
  | string
  | Uint8Array
  | readonly Shape[]
  | { readonly [key: string]: Shape };

export interface Run {
  readonly insert: string;
  readonly attributes?: Readonly<Record<string, unknown>> | undefined;
}

/** Arrays among the root types; the other roots are maps, or ProseMirror documents by name. */
export const ROOT_ARRAYS: readonly string[] = ['sessions', 'inbox'];
export const OUTLINE = 'outline';

/**
 * The anchor of a deleted sentence points at a former place, and the two CRDTs may choose different
 * ones where new text filled the gap (ADR-0003); the ledger re-anchors it anyway (M00-10d).
 */
export const DEAD_ANCHOR = 'anchor of a deleted sentence';

/** Whether a record's anchor is that of a deleted sentence. */
export const isDeadAnchor = (key: string, status: unknown): boolean =>
  key === 'anchor' && status === 'deleted';

/** ProseMirror documents among the root maps, by name. */
export const isProseRoot = (name: string): boolean =>
  ['prose:', 'sketch:', 'note:'].some((prefix) => name.startsWith(prefix));

/** Marks as Loro reports them: `true` for a mark without attrs; no entry for a removed mark. */
function marks(attributes: Run['attributes']): Record<string, Shape> {
  const result: Record<string, Shape> = {};
  for (const [key, value] of Object.entries(attributes ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    const empty = typeof value === 'object' && Object.keys(value).length === 0;
    result[key] = empty ? true : (value as Shape);
  }
  return result;
}

/** A text's runs, adjacent runs with equal marks joined; its string where nothing is marked. */
export function textShape(delta: readonly Run[]): Shape {
  const runs: { insert: string; attributes: Record<string, Shape> }[] = [];
  for (const run of delta) {
    if (typeof run.insert !== 'string' || run.insert === '') continue;
    const attributes = marks(run.attributes);
    const last = runs.at(-1);
    if (last !== undefined && JSON.stringify(last.attributes) === JSON.stringify(attributes)) {
      last.insert += run.insert;
    } else runs.push({ insert: run.insert, attributes });
  }
  if (runs.every((run) => Object.keys(run.attributes).length === 0)) {
    return runs.map((run) => run.insert).join('');
  }
  return runs.map((run) =>
    Object.keys(run.attributes).length === 0
      ? { insert: run.insert }
      : { insert: run.insert, attributes: run.attributes },
  );
}

/** A plain value; a snapshot record's version is a different encoding in each CRDT. */
export function valueShape(value: unknown): Shape {
  if (value instanceof Uint8Array) return value;
  if (Array.isArray(value)) return value.map(valueShape);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        key === 'frontiers' && item instanceof Uint8Array ? 'version' : valueShape(item),
      ]),
    );
  }
  return value as Shape;
}

export interface OutlineNode<T> {
  readonly key: string;
  readonly record: T;
  readonly children: readonly OutlineNode<T>[];
}

/** The section records of the outline map as a tree, siblings in their order. */
export function outlineTree(outline: Y.Map<unknown>): OutlineNode<Y.Map<unknown>>[] {
  const byParent = new Map<
    string | null,
    { key: string; order: string; record: Y.Map<unknown> }[]
  >();
  for (const [key, record] of outline.entries()) {
    if (!(record instanceof Y.Map)) continue;
    const parent: unknown = record.get('parent');
    const order: unknown = record.get('order');
    const siblings = byParent.get(typeof parent === 'string' ? parent : null) ?? [];
    siblings.push({ key, order: typeof order === 'string' ? order : '', record });
    byParent.set(typeof parent === 'string' ? parent : null, siblings);
  }
  const build = (parent: string | null): OutlineNode<Y.Map<unknown>>[] =>
    (byParent.get(parent) ?? [])
      .sort((a, b) => (a.order === b.order ? (a.key < b.key ? -1 : 1) : a.order < b.order ? -1 : 1))
      .map(({ key, record }) => ({ key, record, children: build(key) }));
  return build(null);
}

/** Section IDs of the outline in document order. */
export function sectionOrder(outline: Y.Map<unknown>): string[] {
  const ids: string[] = [];
  const walk = (nodes: readonly OutlineNode<unknown>[]): void => {
    for (const node of nodes) {
      if (node.key.startsWith('sec-')) ids.push(node.key);
      walk(node.children);
    }
  };
  walk(outlineTree(outline));
  return ids;
}

/** A root nobody wrote to: Loro lists one as soon as it is asked for, Yjs not before a write. */
export const isEmptyRoot = (shape: Shape): boolean =>
  (Array.isArray(shape) && shape.length === 0) ||
  (shape !== null &&
    typeof shape === 'object' &&
    !Array.isArray(shape) &&
    !(shape instanceof Uint8Array) &&
    Object.keys(shape).length === 0);

class Shaper {
  readonly #doc: Y.Doc;

  constructor(doc: Y.Doc) {
    this.#doc = doc;
  }

  type(type: unknown): Shape {
    if (type instanceof Y.XmlText || type instanceof Y.Text) {
      return textShape(type.toDelta() as Run[]);
    }
    if (type instanceof Y.XmlElement || type instanceof Y.XmlFragment) return this.prose(type);
    if (type instanceof Y.Map) return this.map(type);
    if (type instanceof Y.Array) return type.toArray().map((item) => this.type(item));
    return valueShape(type);
  }

  prose(node: Y.XmlElement | Y.XmlFragment): Shape {
    const isElement = node instanceof Y.XmlElement;
    return {
      nodeName: isElement ? node.nodeName : 'doc',
      attributes: isElement ? valueShape(node.getAttributes()) : {},
      children: node.toArray().map((child) => this.type(child)),
    };
  }

  map(map: Y.Map<unknown>, without: readonly string[] = []): Record<string, Shape> {
    const result: Record<string, Shape> = {};
    for (const [key, value] of map.entries()) {
      if (without.includes(key)) continue;
      result[key] = isDeadAnchor(key, map.get('status'))
        ? DEAD_ANCHOR
        : key === 'anchor' && value instanceof Uint8Array
          ? this.anchor(value)
          : this.type(value);
    }
    return result;
  }

  outline(outline: Y.Map<unknown>): Shape {
    const node = ({ record, children }: OutlineNode<Y.Map<unknown>>): Shape => ({
      ...this.map(record, ['parent', 'order']),
      children: children.map(node),
    });
    return outlineTree(outline).map(node);
  }

  anchor(bytes: Uint8Array): number {
    const position = Y.createAbsolutePositionFromRelativePosition(
      Y.decodeRelativePosition(bytes),
      this.#doc,
    );
    return position?.index ?? -1;
  }
}

/** The whole document; `toJSON` of the Loro document in the same shape is in testing/. */
export function yjsShape(doc: Y.Doc): Record<string, Shape> {
  const shaper = new Shaper(doc);
  const result: Record<string, Shape> = {};
  for (const name of [...doc.share.keys()].sort()) {
    const shape =
      name === OUTLINE
        ? shaper.outline(doc.getMap(name))
        : isProseRoot(name)
          ? shaper.prose(doc.getXmlFragment(name))
          : ROOT_ARRAYS.includes(name)
            ? shaper.type(doc.getArray(name))
            : shaper.map(doc.getMap(name));
    if (!isEmptyRoot(shape)) result[name] = shape;
  }
  return result;
}

/** One ProseMirror document, as the first screen reads it. */
export const proseShape = (doc: Y.Doc, name: string): Shape =>
  new Shaper(doc).prose(doc.getXmlFragment(name));
