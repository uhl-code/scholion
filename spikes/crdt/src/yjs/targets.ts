// Where the Yjs mirror (mirror.ts) writes each Loro container: the kinds of target, the roots by
// their ID, the same targets in a fork, and the small conversions both directions share.
import {
  type Container,
  type ContainerID,
  type LoroDoc,
  LoroList,
  LoroMap,
  LoroMovableList,
  LoroText,
  type LoroTree,
  type Value,
} from 'loro-crdt/web';
import * as Y from 'yjs';
import { isProseRoot } from './shape.ts';

export type Parent = Y.XmlElement | Y.XmlFragment;
/** The Yjs types the mirror writes into. */
export type YType = Y.Map<unknown> | Y.Array<unknown> | Y.Text | Parent;

/** What a Loro container is written into. */
export type Target =
  | { readonly kind: 'map'; readonly type: Y.Map<unknown> }
  | { readonly kind: 'array'; readonly type: Y.Array<unknown> }
  | { readonly kind: 'text'; readonly type: Y.Text }
  /** A ProseMirror node's map: its name never changes, its two containers are the next two. */
  | { readonly kind: 'node'; readonly type: Parent }
  | { readonly kind: 'attributes'; readonly type: Parent }
  | { readonly kind: 'children'; readonly type: Parent }
  | { readonly kind: 'outline'; readonly type: Y.Map<unknown>; readonly tree: LoroTree };

export type Context = 'plain' | 'prose';

// Root names may hold colons themselves (`prose:sec-…`); the type is after the last one.
const ROOT = /^cid:root-(.+):(Map|List|MovableList|Text|Tree)$/;

export const isContainer = (value: unknown): value is Container =>
  value instanceof LoroMap ||
  value instanceof LoroList ||
  value instanceof LoroMovableList ||
  value instanceof LoroText;

/** Loro marks a run with `true`; y-prosemirror formats it with the mark's attrs, `{}` here. */
export function formatting(
  attributes: Readonly<Record<string, Value>> | undefined,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attributes ?? {})) {
    result[key] = value === true ? {} : (value ?? null);
  }
  return result;
}

export function nodeName(map: LoroMap): string {
  const name: unknown = map.get('nodeName');
  if (typeof name !== 'string') throw new Error(`${map.id} is no ProseMirror node`);
  return name;
}

/** Where a root container of Loro goes in Yjs, from its ID. */
export function rootTarget(doc: Y.Doc, loro: LoroDoc, id: ContainerID): Target {
  const [, name, kind] = ROOT.exec(id) ?? [];
  if (name === undefined) throw new Error(`${id} appeared before its parent`);
  switch (kind) {
    case 'Map':
      return isProseRoot(name)
        ? { kind: 'node', type: doc.getXmlFragment(name) }
        : { kind: 'map', type: doc.getMap(name) };
    case 'List':
    case 'MovableList':
      return { kind: 'array', type: doc.getArray(name) };
    case 'Text':
      return { kind: 'text', type: doc.getText(name) };
    case 'Tree':
      return { kind: 'outline', type: doc.getMap(name), tree: loro.getTree(name) };
    default:
      throw new Error(`no Yjs type for ${id}`);
  }
}

/** The same target in `doc`, which holds a copy of the state of the target's document. */
export function resolveTarget(doc: Y.Doc, loro: LoroDoc, id: ContainerID, target: Target): Target {
  const { type } = target;
  const item = type._item;
  if (item !== null) {
    const content = Y.getItem(doc.store, item.id).content;
    if (!(content instanceof Y.ContentType)) throw new Error(`${id} has no Yjs type`);
    return { ...target, type: content.type } as Target;
  }
  // A root, also where a ProseMirror document's attributes and children are its fragment.
  const name = Y.findRootTypeKey(type);
  if (target.kind === 'outline') {
    return { kind: 'outline', type: doc.getMap(name), tree: loro.getTree(name) };
  }
  const root =
    type instanceof Y.XmlFragment
      ? doc.getXmlFragment(name)
      : type instanceof Y.Map
        ? doc.getMap(name)
        : type instanceof Y.Array
          ? doc.getArray(name)
          : doc.getText(name);
  return { ...target, type: root } as Target;
}
