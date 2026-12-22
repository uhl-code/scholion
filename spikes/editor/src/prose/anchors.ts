// Sentence anchors in the runs of text that loro-prosemirror keeps (M00-11f, ADR-0003). It deletes
// and creates runs where a paragraph or a run is split or joined, and an anchor in a deleted run is
// worse than dead: Loro still reports it alive, at an offset of a text no longer in the document.
// And it writes a text as the difference between its old and its new state, which can keep the first
// letter of a deleted sentence as that of the next one. So an anchor is resolved only through the
// runs the section has now, and after a local edit ProseMirror's mapping, not Loro, says where the
// sentence went.
import type { Node } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import { Mapping } from '@tiptap/pm/transform';
import { type ContainerID, Cursor, LoroList, LoroMap, LoroText, type LoroDoc } from 'loro-crdt/web';
import { loroSyncPluginKey } from 'loro-prosemirror';

interface Run {
  readonly text: LoroText;
  /** The ProseMirror position in front of its first character. */
  readonly start: number;
}

/** The runs of text below a bound node whose content starts at `start`, in document order. */
function* runsOf(map: LoroMap, doc: Node, start: number): Generator<Run> {
  const children = map.get('children');
  if (!(children instanceof LoroList)) return;
  let position = start;
  for (const child of children.toArray() as unknown[]) {
    if (child instanceof LoroText) {
      yield { text: child, start: position };
      position += child.length;
    } else if (child instanceof LoroMap) {
      yield* runsOf(child as LoroMap, doc, position + 1);
      position += doc.nodeAt(position)?.nodeSize ?? 0;
    }
  }
}

export type Place =
  /** The anchored character is there, at this ProseMirror position. */
  | { readonly kind: 'alive'; readonly position: number }
  /** It is deleted; this is its former place in a run that is still there. */
  | { readonly kind: 'dead'; readonly position: number }
  /** It has none: its character was deleted here, or its run is no longer in the section. */
  | { readonly kind: 'lost' };

export class ProseAnchors {
  readonly #doc: LoroDoc;
  readonly #root: ContainerID;
  readonly #cursors = new Map<string, Uint8Array>();
  /** Where the living anchors were after the last transaction. */
  #positions = new Map<string, number>();

  constructor(doc: LoroDoc, root: ContainerID) {
    this.#doc = doc;
    this.#root = root;
  }

  bytes(id: string): Uint8Array | undefined {
    return this.#cursors.get(id);
  }

  /** Takes an anchor as another device or an undo step has it. */
  put(id: string, bytes: Uint8Array): void {
    this.#cursors.set(id, bytes);
  }

  /** Anchors the character behind `position`; false where a run has none. */
  set(id: string, position: number, node: Node): boolean {
    for (const { text, start } of this.#runs(node)) {
      if (position < start || position >= start + text.length) continue;
      const cursor = text.getCursor(position - start);
      if (cursor === undefined) return false;
      this.#cursors.set(id, cursor.encode());
      this.#positions.set(id, position);
      cursor.free();
      return true;
    }
    return false;
  }

  place(id: string, node: Node): Place {
    const bytes = this.#cursors.get(id);
    if (bytes === undefined) return { kind: 'lost' };
    const cursor = Cursor.decode(bytes);
    const run = [...this.#runs(node)].find(({ text }) => text.id === cursor.containerId());
    const found = run && this.#doc.getCursorPos(cursor);
    cursor.free();
    if (run === undefined || found === undefined) return { kind: 'lost' };
    const dead = found.update !== undefined;
    found.update?.free();
    return { kind: dead ? 'dead' : 'alive', position: run.start + found.offset };
  }

  /** Carries the anchors through every local edit, once the binding has written it to Loro. */
  plugin(): Plugin<Mapping | undefined> {
    const plugin: Plugin<Mapping | undefined> = new Plugin<Mapping | undefined>({
      state: {
        init: () => undefined,
        apply: (tr, mapping) => {
          const appended = tr.getMeta('appendedTransaction') !== undefined;
          const foreign = tr.docChanged && tr.getMeta(loroSyncPluginKey) !== undefined;
          // The binding replaces the whole document, so its mapping says nothing.
          if (foreign || (appended && mapping === undefined)) return undefined;
          const whole = new Mapping(appended ? mapping?.maps : []);
          whole.appendMapping(tr.mapping);
          return whole;
        },
      },
      view: () => ({
        update: ({ state }, previous) => {
          if (state.doc.eq(previous.doc)) return;
          const mapping = plugin.getState(state);
          if (mapping !== undefined) this.#carry(mapping, state.doc);
          this.#remember(state.doc);
        },
      }),
    });
    return plugin;
  }

  #runs(node: Node): Generator<Run> {
    const root = this.#doc.getContainerById(this.#root);
    if (!(root instanceof LoroMap)) throw new Error(`${this.#root} is not a map`);
    return runsOf(root, node, 0);
  }

  #carry(mapping: Mapping, node: Node): void {
    for (const [id, before] of this.#positions) {
      const { pos, deletedAfter } = mapping.mapResult(before);
      const place = this.place(id, node);
      if (deletedAfter) {
        // The ledger's to decide: the sentence's next character, or none (versioning.md).
        this.#cursors.delete(id);
      } else if (place.kind !== 'alive' || place.position !== pos) {
        this.set(id, pos, node);
      }
    }
  }

  #remember(node: Node): void {
    this.#positions = new Map(
      [...this.#cursors.keys()].flatMap((id) => {
        const place = this.place(id, node);
        return place.kind === 'alive' ? [[id, place.position] as const] : [];
      }),
    );
  }
}
