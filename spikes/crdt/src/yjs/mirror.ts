// The Yjs baseline of ADR-0003 (M00-10b): a mirror that writes every local commit of a Loro
// document into a Yjs document of the same device, so that the generator of M00-10 drives both
// CRDTs with the same edits and the Loro project stays as it was. Loro reports a commit's changes
// synchronously, parents before children; one commit becomes one Yjs transaction, and a new Loro
// peer per session a new Yjs client ID.
//
// The Yjs document is laid out as a Yjs app would lay it out:
// - ProseMirror documents (`prose:`, `sketch:`, `note:`) as y-prosemirror stores them: the document
//   a `Y.XmlFragment`, each node a `Y.XmlElement` with its attributes, each run of text a
//   `Y.XmlText` with marks as formatting (`{ em: {} }`, as y-prosemirror writes a mark's attrs).
// - The outline as a map of section records with a parent reference and an order key (Loro's
//   fractional index); Yjs cannot move a record with its content, so a move writes a copy of the
//   record and deletes the old one.
// - The inbox (a movable list in Loro) as an array, a move likewise as delete + insert of a copy.
// - Sentence anchors as Yjs relative positions at the same character, and the version of a daily
//   snapshot record as `Y.encodeSnapshot`, as y-prosemirror's version history stores it.
// - Everything else as maps, arrays and texts. Garbage collection is off, so history stays.
import {
  type Container,
  type ContainerID,
  Cursor,
  type Diff,
  type LoroDoc,
  type LoroEventBatch,
  LoroList,
  LoroMap,
  LoroMovableList,
  LoroText,
  type TreeID,
  type Value,
} from 'loro-crdt/web';
import * as Y from 'yjs';
import {
  type Context,
  formatting,
  isContainer,
  nodeName,
  type Parent,
  resolveTarget,
  rootTarget,
  type Target,
  type YType,
} from './targets.ts';

interface Deferred {
  readonly map: Y.Map<unknown>;
  readonly key: string;
  readonly anchor: Uint8Array;
}

/** One device's Yjs document, kept equal to its Loro document. */
export class YjsMirror {
  readonly doc: Y.Doc;
  readonly #loro: LoroDoc;
  readonly #targets = new Map<ContainerID, Target>();
  /** Outline node → key of its section record, for parent references. */
  readonly #sectionKeys = new Map<TreeID, string>();
  #pending: Uint8Array[] = [];
  #peer: bigint | null = null;
  /** Loro swallows what its event callback throws; the mirror keeps it for its next caller. */
  #failure: unknown = undefined;
  readonly #unsubscribe: () => void;

  private constructor(loro: LoroDoc, doc: Y.Doc) {
    this.#loro = loro;
    this.doc = doc;
    this.#unsubscribe = loro.subscribe((batch) => {
      this.#apply(batch);
    });
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === this) this.#pending.push(update);
    });
  }

  /** Mirrors `loro` from now on; it must be empty, or every earlier change is missing. */
  static start(loro: LoroDoc): YjsMirror {
    return new YjsMirror(loro, new Y.Doc({ gc: false }));
  }

  /** The mirror of `loro`, a fork of this mirror's Loro document taken now. */
  fork(loro: LoroDoc): YjsMirror {
    this.#check();
    const doc = new Y.Doc({ gc: false });
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(this.doc));
    const mirror = new YjsMirror(loro, doc);
    for (const [id, target] of this.#targets)
      mirror.#targets.set(id, resolveTarget(mirror.doc, loro, id, target));
    for (const [node, key] of this.#sectionKeys) mirror.#sectionKeys.set(node, key);
    return mirror;
  }

  /** Everything mirrored since the last call as one update, as a Yjs app persists a batch. */
  takeUpdate(): Uint8Array {
    this.#check();
    const update = Y.mergeUpdates(this.#pending);
    this.#pending = [];
    return update;
  }

  /** The whole document as a Yjs app writes its state file; what was pending is in it. */
  state(): Uint8Array {
    this.#check();
    this.#pending = [];
    return Y.encodeStateAsUpdate(this.doc);
  }

  stop(): void {
    this.#unsubscribe();
    this.doc.destroy();
  }

  #check(): void {
    if (this.#failure !== undefined) {
      throw new Error('the Yjs mirror missed a change', { cause: this.#failure });
    }
  }

  #apply(batch: LoroEventBatch): void {
    if (batch.by !== 'local' || this.#failure !== undefined) return;
    try {
      this.#mirror(batch);
    } catch (error) {
      this.#failure = error;
    }
  }

  #mirror(batch: LoroEventBatch): void {
    const peer = this.#loro.peerId;
    if (peer !== this.#peer) {
      this.#peer = peer;
      // Yjs client IDs are 32-bit; a new Loro peer per session is a new Yjs client too.
      this.doc.clientID = Number(BigInt.asUintN(32, peer));
    }
    this.doc.transact(() => {
      // Containers created in this commit are written whole from Loro's state, which is the state
      // after the commit; their own events would write it twice.
      const adopted = new Set<ContainerID>();
      // Anchors last: Loro reports the ledger, nearer the root, before the text the anchor is in.
      const anchors: Deferred[] = [];
      for (const event of batch.events) {
        if (adopted.has(event.target)) continue;
        this.#applyDiff(this.#target(event.target), event.diff, adopted, anchors);
      }
      for (const { map, key, anchor } of anchors) map.set(key, this.#anchor(anchor));
    }, this);
  }

  #target(id: ContainerID): Target {
    const known = this.#targets.get(id);
    if (known !== undefined) return known;
    const target = rootTarget(this.doc, this.#loro, id);
    this.#targets.set(id, target);
    return target;
  }

  #applyDiff(target: Target, diff: Diff, adopted: Set<ContainerID>, anchors: Deferred[]): void {
    if (diff.type === 'map') {
      for (const [key, value] of Object.entries(diff.updated)) {
        this.#setKey(target, key, value, adopted, anchors);
      }
    } else if (diff.type === 'list' && (target.kind === 'array' || target.kind === 'children')) {
      let index = 0;
      for (const op of diff.diff) {
        if (op.retain !== undefined) index += op.retain;
        else if (op.delete !== undefined) target.type.delete(index, op.delete);
        else {
          this.#insertItems(target, index, op.insert, adopted, anchors);
          index += op.insert.length;
        }
      }
    } else if (diff.type === 'text' && target.kind === 'text') {
      let index = 0;
      for (const op of diff.diff) {
        if (op.retain !== undefined) {
          if (op.attributes !== undefined) {
            target.type.format(index, op.retain, formatting(op.attributes));
          }
          index += op.retain;
        } else if (op.delete !== undefined) target.type.delete(index, op.delete);
        else {
          // Without attributes Yjs would take the formatting of the text before.
          target.type.insert(index, op.insert, formatting(op.attributes));
          index += op.insert.length;
        }
      }
    } else if (diff.type === 'tree' && target.kind === 'outline') {
      for (const item of diff.diff) {
        if (item.action === 'delete') {
          target.type.delete(this.#sectionKeys.get(item.target) ?? item.target);
        } else {
          this.#placeSection(target, item.target, item.parent, item.fractionalIndex, adopted);
        }
      }
    } else {
      throw new Error(`a ${diff.type} change for a ${target.kind}`);
    }
  }

  #setKey(
    target: Target,
    key: string,
    value: Value | Container | undefined,
    adopted: Set<ContainerID>,
    anchors: Deferred[],
  ): void {
    switch (target.kind) {
      case 'map': {
        if (value === undefined) target.type.delete(key);
        else if (isContainer(value)) {
          const type = this.#fresh(value, 'plain');
          target.type.set(key, type);
          this.#fill(type, value, 'plain', adopted, anchors);
        } else if (key === 'anchor' && value instanceof Uint8Array) {
          anchors.push({ map: target.type, key, anchor: value });
        } else target.type.set(key, this.#value(value));
        return;
      }
      case 'node':
        // A root document's three keys, set once when loro-prosemirror creates it.
        if (key === 'nodeName') return;
        if ((key === 'attributes' || key === 'children') && isContainer(value)) {
          this.#fill(target.type, value, key, adopted, anchors);
          return;
        }
        break;
      case 'attributes':
        if (target.type instanceof Y.XmlElement) {
          if (value === undefined) target.type.removeAttribute(key);
          else if (!isContainer(value)) target.type.setAttribute(key, this.#value(value));
          return;
        }
        break;
      default:
        break;
    }
    throw new Error(`cannot set ${key} on a ${target.kind}`);
  }

  #insertItems(
    target: Extract<Target, { kind: 'array' | 'children' }>,
    index: number,
    items: readonly (Value | Container)[],
    adopted: Set<ContainerID>,
    anchors: Deferred[],
  ): void {
    const context: Context = target.kind === 'children' ? 'prose' : 'plain';
    let at = index;
    let values: unknown[] = [];
    const flush = (): void => {
      if (values.length === 0) return;
      if (target.kind !== 'array') throw new Error('a ProseMirror node holds only nodes and text');
      target.type.insert(at, values);
      at += values.length;
      values = [];
    };
    for (const item of items) {
      if (!isContainer(item)) {
        values.push(this.#value(item));
        continue;
      }
      flush();
      const type = this.#fresh(item, context);
      if (target.kind === 'array') target.type.insert(at, [type]);
      else target.type.insert(at, [type as Y.XmlElement | Y.XmlText]);
      this.#fill(type, item, context, adopted, anchors);
      at++;
    }
    flush();
  }

  /** A new record in the outline map; for a move, a copy that replaces the old one. */
  #placeSection(
    outline: Extract<Target, { kind: 'outline' }>,
    node: TreeID,
    parent: TreeID | undefined,
    order: string,
    adopted: Set<ContainerID>,
  ): void {
    const data = outline.tree.getNodeByID(node)?.data;
    if (data === undefined) throw new Error(`no outline node ${node}`);
    const id: unknown = data.get('id');
    const key = this.#sectionKeys.get(node) ?? (typeof id === 'string' ? id : node);
    this.#sectionKeys.set(node, key);
    const record = new Y.Map<unknown>();
    outline.type.set(key, record);
    record.set('parent', parent === undefined ? null : (this.#sectionKeys.get(parent) ?? parent));
    record.set('order', order);
    this.#fill(record, data, 'plain', adopted, []);
  }

  #fresh(container: Container, context: Context): YType {
    if (container instanceof LoroText) return context === 'prose' ? new Y.XmlText() : new Y.Text();
    if (container instanceof LoroMap) {
      return context === 'prose' ? new Y.XmlElement(nodeName(container)) : new Y.Map();
    }
    if (container instanceof LoroList || container instanceof LoroMovableList) return new Y.Array();
    throw new Error(`no Yjs type for ${container.kind()}`);
  }

  /**
   * Writes a container's current state into `type`, which is already in the document, and
   * remembers where each container below it went. `attributes` and `children` are the two
   * containers of a ProseMirror node, written into the node's element.
   */
  #fill(
    type: YType,
    container: Container,
    context: Context | 'attributes' | 'children',
    adopted: Set<ContainerID>,
    anchors: Deferred[],
  ): void {
    adopted.add(container.id);
    if (container instanceof LoroText && type instanceof Y.Text) {
      this.#targets.set(container.id, { kind: 'text', type });
      let index = 0;
      for (const op of container.toDelta()) {
        if (op.insert === undefined) continue;
        type.insert(index, op.insert, formatting(op.attributes));
        index += op.insert.length;
      }
    } else if (container instanceof LoroMap && context === 'attributes') {
      const element = type as Parent;
      this.#targets.set(container.id, { kind: 'attributes', type: element });
      for (const key of container.keys() as string[]) {
        const value: unknown = container.get(key);
        if (element instanceof Y.XmlElement) element.setAttribute(key, this.#value(value as Value));
      }
    } else if (container instanceof LoroMap && type instanceof Y.XmlElement) {
      this.#targets.set(container.id, { kind: 'node', type });
      for (const key of ['attributes', 'children'] as const) {
        const inner: unknown = container.get(key);
        if (isContainer(inner)) this.#fill(type, inner, key, adopted, anchors);
      }
    } else if (container instanceof LoroMap && type instanceof Y.Map) {
      const target = { kind: 'map', type } as const;
      this.#targets.set(container.id, target);
      for (const key of container.keys() as string[]) {
        const value: unknown = container.get(key);
        this.#setKey(target, key, value as Value | Container, adopted, anchors);
      }
    } else if (container instanceof LoroList || container instanceof LoroMovableList) {
      const target =
        context === 'children'
          ? ({ kind: 'children', type: type as Parent } as const)
          : ({ kind: 'array', type: type as Y.Array<unknown> } as const);
      this.#targets.set(container.id, target);
      this.#insertItems(target, 0, container.toArray() as (Value | Container)[], adopted, anchors);
    } else {
      throw new Error(`cannot write a ${container.kind()} into a ${type.constructor.name}`);
    }
  }

  /** A plain value; the version of a snapshot record becomes a Yjs snapshot of this moment. */
  #value(value: Value): unknown {
    if (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      !(value instanceof Uint8Array) &&
      value['frontiers'] instanceof Uint8Array
    ) {
      return { ...value, frontiers: Y.encodeSnapshot(Y.snapshot(this.doc)) };
    }
    return value;
  }

  /** A Loro cursor as a Yjs relative position at the same character. */
  #anchor(bytes: Uint8Array): Uint8Array {
    const cursor = Cursor.decode(bytes);
    const target = this.#targets.get(cursor.containerId());
    const position = this.#loro.getCursorPos(cursor);
    if (target?.kind !== 'text' || position === undefined) {
      throw new Error(`the anchor in ${cursor.containerId()} does not resolve`);
    }
    return Y.encodeRelativePosition(
      Y.createRelativePositionFromTypeIndex(target.type, position.offset),
    );
  }
}
