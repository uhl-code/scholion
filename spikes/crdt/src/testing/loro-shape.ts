// A Loro project document in the shape of yjs/shape.ts, for tests that compare the Yjs mirror
// with the document it mirrors (M00-10b).
import {
  type Container,
  Cursor,
  type LoroDoc,
  LoroList,
  LoroMap,
  LoroMovableList,
  LoroText,
  LoroTree,
  type LoroTreeNode,
} from 'loro-crdt/web';
import {
  DEAD_ANCHOR,
  isDeadAnchor,
  isEmptyRoot,
  type Run,
  type Shape,
  textShape,
  valueShape,
} from '../yjs/shape.ts';

const isContainer = (value: unknown): value is Container =>
  value instanceof LoroMap ||
  value instanceof LoroList ||
  value instanceof LoroMovableList ||
  value instanceof LoroText ||
  value instanceof LoroTree;

class Shaper {
  readonly #doc: LoroDoc;

  constructor(doc: LoroDoc) {
    this.#doc = doc;
  }

  value(value: unknown): Shape {
    if (!isContainer(value)) return valueShape(value);
    if (value instanceof LoroText) return textShape(value.toDelta() as Run[]);
    if (value instanceof LoroMap) return this.map(value);
    if (value instanceof LoroTree) return value.roots().map((node) => this.node(node));
    if (value instanceof LoroList || value instanceof LoroMovableList) {
      return value.toArray().map((item: unknown) => this.value(item));
    }
    throw new Error(`no shape for ${value.kind()}`);
  }

  map(map: LoroMap): Record<string, Shape> {
    const result: Record<string, Shape> = {};
    for (const key of map.keys() as string[]) {
      const value: unknown = map.get(key);
      result[key] = isDeadAnchor(key, map.get('status'))
        ? DEAD_ANCHOR
        : key === 'anchor' && value instanceof Uint8Array
          ? this.anchor(value)
          : this.value(value);
    }
    return result;
  }

  node(node: LoroTreeNode): Shape {
    return {
      ...this.map(node.data),
      children: (node.children() ?? []).map((child) => this.node(child)),
    };
  }

  anchor(bytes: Uint8Array): number {
    return this.#doc.getCursorPos(Cursor.decode(bytes))?.offset ?? -1;
  }
}

export function loroShape(doc: LoroDoc): Record<string, Shape> {
  const shaper = new Shaper(doc);
  const result: Record<string, Shape> = {};
  for (const [name, id] of Object.entries(doc.getShallowValue()).sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    const shape = shaper.value(doc.getContainerById(id));
    if (!isEmptyRoot(shape)) result[name] = shape;
  }
  return result;
}
