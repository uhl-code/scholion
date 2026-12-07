// The containers of a project document as the app will lay them out (docs/tech/data-model.md), and
// ProseMirror documents as loro-prosemirror 0.4.4 stores them (src/lib.ts there): every node is a
// LoroMap with `nodeName`, an `attributes` LoroMap and a `children` LoroList, created even when
// empty; each run of text between inline nodes is one LoroText with its marks.
import {
  type Container,
  type ContainerID,
  type LoroDoc,
  LoroList,
  LoroMap,
  LoroMovableList,
  LoroText,
  type Value,
} from 'loro-crdt/web';

type ContainerClass<T extends Container> = abstract new (...args: never[]) => T;

/**
 * Handles of one document's containers by ID, cached, so that the generator can describe a
 * container once by its ID and use it on two devices that edit their own copies.
 */
export class Handles {
  readonly doc: LoroDoc;
  readonly #cache = new Map<ContainerID, Container>();

  constructor(doc: LoroDoc) {
    this.doc = doc;
  }

  get<T extends Container>(id: ContainerID, type: ContainerClass<T>): T {
    const cached = this.#cache.get(id);
    const container = cached ?? this.doc.getContainerById(id);
    if (!(container instanceof type)) throw new Error(`${id} is not a ${type.name}`);
    if (cached === undefined) this.#cache.set(id, container);
    return container;
  }

  text(id: ContainerID): LoroText {
    return this.get(id, LoroText);
  }

  list(id: ContainerID): LoroList {
    return this.get(id, LoroList);
  }

  map(id: ContainerID): LoroMap {
    return this.get(id, LoroMap);
  }

  movableList(id: ContainerID): LoroMovableList {
    return this.get(id, LoroMovableList);
  }
}

/** A ProseMirror node: its map and its list of children. */
export interface PmNode {
  readonly map: LoroMap;
  readonly children: LoroList;
}

function fillNode(map: LoroMap, nodeName: string, attrs: Readonly<Record<string, Value>>): PmNode {
  map.set('nodeName', nodeName);
  const attributes = map.setContainer('attributes', new LoroMap());
  for (const [key, value] of Object.entries(attrs)) attributes.set(key, value);
  return { map, children: map.setContainer('children', new LoroList()) };
}

/** The root of one ProseMirror document, e.g. `prose:sec-…`, as loro-prosemirror creates it. */
export function rootNode(doc: LoroDoc, name: string): PmNode {
  return fillNode(doc.getMap(name), 'doc', {});
}

export function insertNode(
  list: LoroList,
  index: number,
  nodeName: string,
  attrs: Readonly<Record<string, Value>>,
): PmNode {
  return fillNode(list.insertContainer(index, new LoroMap()), nodeName, attrs);
}

export function insertTextRun(list: LoroList, index: number): LoroText {
  return list.insertContainer(index, new LoroText());
}

/** Marks of the prose schema and how they grow when text is typed at their edge. */
export const TEXT_STYLES = {
  em: { expand: 'after' },
  strong: { expand: 'after' },
  link: { expand: 'none' },
} as const;
