// The outline as M01 will keep it (docs/tech/data-model.md): a LoroTree whose nodes carry the data
// of their section, and a trash node, a root of its own whose ID `meta.trashRootId` holds, under
// which deleted sections wait. Every command is one commit, as a command of packages/core will be;
// creating a section is two, so that undoing it moves the section back instead of deleting it.
// The property tests run this in Node, so it takes Loro's default entry; pages load Loro through
// `loro-crdt/web` (loro.ts).
import { type LoroDoc, LoroText, type LoroTree, type LoroTreeNode, type TreeID } from 'loro-crdt';

export type SectionId = `sec-${string}`;

/** Origins with this prefix are left out of the undo stack (history.ts). */
export const SYSTEM_ORIGIN = 'sys:';

export type SectionStatus = 'idea' | 'sketched' | 'drafted' | 'revised' | 'final';

/** Where a section goes: under `parent` (null: top level), as its `index`-th child. */
export interface Place {
  readonly parent: SectionId | null;
  readonly index: number;
}

/** A section without Loro's identities and sort keys, so that two documents can be compared. */
export interface SectionView {
  readonly id: SectionId;
  readonly title: string;
  readonly status: SectionStatus;
  readonly deletedAt: string | null;
  readonly children: readonly SectionView[];
}

export interface OutlineView {
  readonly sections: readonly SectionView[];
  readonly trash: readonly SectionView[];
}

const SECTION_ID = /^sec-[0-9a-hjkmnp-tv-z]{8}$/;

export function isSectionId(value: unknown): value is SectionId {
  return typeof value === 'string' && SECTION_ID.test(value);
}

/** Words of a title: the runs between white space, with where each starts and ends. */
export function titleWords(title: string): { word: string; start: number; end: number }[] {
  return Array.from(title.matchAll(/\S+/g), (match) => ({
    word: match[0],
    start: match.index,
    end: match.index + match[0].length,
  }));
}

export class Outline {
  readonly doc: LoroDoc;
  readonly #tree: LoroTree;
  readonly #nodes = new Map<SectionId, TreeID>();

  constructor(doc: LoroDoc) {
    this.doc = doc;
    // Loro's default sort keys, without jitter; with jitter, which Loro seeds from the peer ID,
    // runs with fixed peers would replay the same too. Whether the app wants jitter: M01.
    this.#tree = doc.getTree('outline');
  }

  /** Lays out an empty outline: the trash node, recorded in `meta`. */
  static create(doc: LoroDoc): Outline {
    const outline = new Outline(doc);
    const trash = outline.#tree.createNode();
    trash.data.set('kind', 'trash');
    doc.getMap('meta').set('trashRootId', trash.id);
    doc.commit({ origin: 'cmd:outline.create' });
    return outline;
  }

  // --- reading --------------------------------------------------------------------------------

  get trashId(): TreeID {
    const id = this.doc.getMap('meta').get('trashRootId');
    if (typeof id !== 'string') throw new Error('the outline has no trash node');
    return id as TreeID;
  }

  #node(id: SectionId): LoroTreeNode {
    let treeId = this.#nodes.get(id);
    if (treeId === undefined) {
      // A section another device created arrives with an import: look it up once.
      for (const node of this.#tree.nodes()) {
        const value = node.data.get('id');
        if (isSectionId(value)) this.#nodes.set(value, node.id);
      }
      treeId = this.#nodes.get(id);
    }
    const node = treeId === undefined ? undefined : this.#tree.getNodeByID(treeId);
    if (node === undefined) throw new Error(`no section ${id}`);
    return node;
  }

  #sectionOf(node: LoroTreeNode | undefined): SectionId | null {
    if (node === undefined) return null;
    const id = node.data.get('id');
    if (!isSectionId(id)) throw new Error(`node ${node.id} is not a section`);
    return id;
  }

  /** Sections that are not in the trash, in document order. */
  sections(): SectionId[] {
    const found: SectionId[] = [];
    const visit = (nodes: readonly LoroTreeNode[]): void => {
      for (const node of nodes) {
        if (node.id === this.trashId) continue;
        const id = this.#sectionOf(node);
        if (id !== null) found.push(id);
        visit(node.children() ?? []);
      }
    };
    visit(this.#tree.roots());
    return found;
  }

  /** Sections directly under the trash node: deleted and withdrawn ones. */
  trashed(): SectionId[] {
    const trash = this.#tree.getNodeByID(this.trashId);
    return (trash?.children() ?? []).map((node) => this.#sectionOf(node) ?? this.#never());
  }

  /** Sections deleted by a user: directly under the trash node, with `deletedAt`. */
  deleted(): SectionId[] {
    return this.trashed().filter((id) => this.#node(id).data.get('deletedAt') !== undefined);
  }

  /**
   * Sections whose creation was undone: directly under the trash node, where they were born, and
   * without `deletedAt`. Redo takes them back to their place.
   */
  withdrawn(): SectionId[] {
    return this.trashed().filter((id) => this.#node(id).data.get('deletedAt') === undefined);
  }

  inTrash(id: SectionId): boolean {
    for (let node = this.#node(id).parent(); node !== undefined; node = node.parent()) {
      if (node.id === this.trashId) return true;
    }
    return false;
  }

  /** The section and every section below it. */
  subtree(id: SectionId): SectionId[] {
    const found: SectionId[] = [];
    const visit = (node: LoroTreeNode): void => {
      found.push(this.#sectionOf(node) ?? this.#never());
      for (const child of node.children() ?? []) visit(child);
    };
    visit(this.#node(id));
    return found;
  }

  /** The children of `parent` (null: the top level, without the trash node). */
  children(parent: SectionId | null): SectionId[] {
    const nodes = parent === null ? this.#tree.roots() : (this.#node(parent).children() ?? []);
    return nodes
      .filter((node) => node.id !== this.trashId)
      .map((node) => this.#sectionOf(node) ?? this.#never());
  }

  title(id: SectionId): string {
    return this.#titleText(id).toString();
  }

  status(id: SectionId): SectionStatus {
    return this.#node(id).data.get('status') as SectionStatus;
  }

  view(): OutlineView {
    const viewOf = (node: LoroTreeNode): SectionView => {
      const deletedAt = node.data.get('deletedAt');
      const id = this.#sectionOf(node) ?? this.#never();
      return {
        id,
        title: this.title(id),
        status: this.status(id),
        deletedAt: typeof deletedAt === 'string' ? deletedAt : null,
        children: (node.children() ?? []).map(viewOf),
      };
    };
    return {
      sections: this.#tree
        .roots()
        .filter((node) => node.id !== this.trashId)
        .map(viewOf),
      trash: (this.#tree.getNodeByID(this.trashId)?.children() ?? []).map(viewOf),
    };
  }

  /**
   * What breaks the outline's rules: a missing or misplaced trash node, a deleted node (commands
   * never delete; the trash is a place), a node that is not a section, a section ID used twice, a
   * parent chain that does not end.
   */
  problems(): string[] {
    const problems: string[] = [];
    const trash = this.#tree.getNodeByID(this.trashId);
    if (trash === undefined || this.#tree.isNodeDeleted(this.trashId)) {
      problems.push('the trash node is gone');
    } else if (trash.parent() !== undefined) {
      problems.push('the trash node is not a root');
    }
    const seen = new Set<string>();
    const all = this.#tree.nodes();
    for (const node of all) {
      if (this.#tree.isNodeDeleted(node.id)) {
        problems.push(`node ${node.id} is deleted`);
        continue;
      }
      let depth = 0;
      for (let up = node.parent(); up !== undefined; up = up.parent()) {
        if (++depth > all.length) {
          problems.push(`the parents of ${node.id} never end`);
          break;
        }
      }
      if (node.id === this.trashId) continue;
      const id = node.data.get('id');
      if (!isSectionId(id)) problems.push(`node ${node.id} is not a section`);
      else if (seen.has(id)) problems.push(`section ${id} appears twice`);
      else seen.add(id);
    }
    return problems;
  }

  // --- commands -------------------------------------------------------------------------------

  /**
   * A new section is born under the trash node in a commit the undo stack ignores, and then moved to
   * its place. Undoing the creation undoes only the move: the section goes back to the trash, with
   * whatever another device has put into it meanwhile, instead of being deleted with it (M00-10c).
   */
  createSection(id: SectionId, place: Place, title: string): void {
    const node = this.#tree.createNode(this.trashId);
    node.data.set('id', id);
    node.data.set('status', 'idea' satisfies SectionStatus);
    node.data.setContainer('title', new LoroText()).insert(0, title);
    this.#nodes.set(id, node.id);
    this.doc.commit({ origin: `${SYSTEM_ORIGIN}outline.bornSection` });
    this.#tree.move(node.id, this.#parentId(place.parent), this.#index(place, id));
    this.#commit('outline.createSection');
  }

  /** Moves a section that is not in the trash to a place outside it, never below itself. */
  moveSection(id: SectionId, place: Place): void {
    if (this.inTrash(id)) throw new Error(`${id} is in the trash: restore it`);
    this.#checkTarget(id, place.parent);
    this.#tree.move(this.#node(id).id, this.#parentId(place.parent), this.#index(place, id));
    this.#commit('outline.moveSection');
  }

  /** Deleting a section moves it under the trash node and dates it (data-model.md, invariant 6). */
  trashSection(id: SectionId, deletedAt: string): void {
    if (this.inTrash(id)) throw new Error(`${id} is in the trash already`);
    const node = this.#node(id);
    this.#tree.move(node.id, this.trashId, this.trashed().length);
    node.data.set('deletedAt', deletedAt);
    this.#commit('outline.trashSection');
  }

  restoreSection(id: SectionId, place: Place): void {
    if (!this.deleted().includes(id)) throw new Error(`${id} is not a deleted section`);
    this.#checkTarget(id, place.parent);
    const node = this.#node(id);
    this.#tree.move(node.id, this.#parentId(place.parent), this.#index(place, id));
    node.data.delete('deletedAt');
    this.#commit('outline.restoreSection');
  }

  /**
   * Inserts `word` before the `at`-th word of the title (at the end when there are fewer), with a
   * space on either side, so that a word typed elsewhere at the same time never runs into it.
   */
  insertWord(id: SectionId, at: number, word: string): void {
    const text = this.#titleText(id);
    const words = titleWords(text.toString());
    text.insert(words[at]?.start ?? text.length, ` ${word} `);
    this.#commit('outline.editTitle');
  }

  /** Deletes `count` words from the `from`-th on, with the spaces between them only. */
  deleteWords(id: SectionId, from: number, count: number): string[] {
    const text = this.#titleText(id);
    const words = titleWords(text.toString()).slice(from, from + count);
    const [first] = words;
    const last = words.at(-1);
    if (first === undefined || last === undefined) return [];
    text.delete(first.start, last.end - first.start);
    this.#commit('outline.editTitle');
    return words.map(({ word }) => word);
  }

  setStatus(id: SectionId, status: SectionStatus): void {
    this.#node(id).data.set('status', status);
    this.#commit('outline.setStatus');
  }

  // --- helpers --------------------------------------------------------------------------------

  #commit(command: string): void {
    this.doc.commit({ origin: `cmd:${command}` });
  }

  #titleText(id: SectionId): LoroText {
    const title: unknown = this.#node(id).data.get('title');
    if (!(title instanceof LoroText)) throw new Error(`${id} has no title text`);
    return title;
  }

  #parentId(parent: SectionId | null): TreeID | undefined {
    return parent === null ? undefined : this.#node(parent).id;
  }

  /**
   * Loro's index for `place`: the place's index among the sections there, clamped, the moving
   * section itself not counted. At the top level the trash node is a root among the sections, so
   * the index is that of the section the new one goes before, or the end.
   */
  #index(place: Place, moving?: SectionId): number {
    const nodes =
      place.parent === null ? this.#tree.roots() : (this.#node(place.parent).children() ?? []);
    const others = nodes.filter((node) => node.data.get('id') !== moving);
    const sections = others.filter((node) => node.id !== this.trashId);
    const before = sections[Math.max(place.index, 0)];
    return before === undefined ? others.length : others.indexOf(before);
  }

  #checkTarget(id: SectionId, parent: SectionId | null): void {
    if (parent === null) return;
    if (this.inTrash(parent)) throw new Error(`${parent} is in the trash`);
    if (this.subtree(id).includes(parent)) throw new Error(`${parent} is inside ${id}`);
  }

  #never(): never {
    throw new Error('a node of the outline is not a section');
  }
}
