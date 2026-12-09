// The outline as M01 will keep it (docs/tech/data-model.md): a LoroTree whose nodes carry the data
// of their section, and two hidden roots whose IDs `meta` holds: the trash node, under which deleted
// sections wait, and the nursery node, where sections are born and where undoing their creation
// takes them back. Every command is one commit, as a command of packages/core will be; creating a
// section is two, so that undoing it moves the section back instead of deleting it.
// The property tests run this in Node, so it takes Loro's default entry; pages load Loro through
// `loro-crdt/web` (loro.ts).
import {
  type LoroDoc,
  LoroText,
  type LoroTree,
  type LoroTreeNode,
  type PeerID,
  type TreeID,
} from 'loro-crdt';
import { treeProblems } from './outline-problems.ts';
import {
  type Birth,
  isSectionId,
  type OutlineView,
  parseBirth,
  type Place,
  type Rescue,
  type SectionId,
  type SectionStatus,
  type SectionView,
  SYSTEM_ORIGIN,
  titleWords,
} from './outline-types.ts';

export * from './outline-types.ts';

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

  /** Lays out an empty outline: the trash node and the nursery node, recorded in `meta`. */
  static create(doc: LoroDoc): Outline {
    const outline = new Outline(doc);
    for (const kind of ['trash', 'nursery'] as const) {
      const node = outline.#tree.createNode();
      node.data.set('kind', kind);
      doc.getMap('meta').set(`${kind}RootId`, node.id);
    }
    doc.commit({ origin: 'cmd:outline.create' });
    return outline;
  }

  // --- reading --------------------------------------------------------------------------------

  get trashId(): TreeID {
    return this.#rootId('trash');
  }

  get nurseryId(): TreeID {
    return this.#rootId('nursery');
  }

  #rootId(kind: 'trash' | 'nursery'): TreeID {
    const id = this.doc.getMap('meta').get(`${kind}RootId`);
    if (typeof id !== 'string') throw new Error(`the outline has no ${kind} node`);
    return id as TreeID;
  }

  #isHidden(node: LoroTreeNode): boolean {
    return node.id === this.trashId || node.id === this.nurseryId;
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

  /** Sections in the outline: neither deleted nor withdrawn, in document order. */
  sections(): SectionId[] {
    const found: SectionId[] = [];
    const visit = (nodes: readonly LoroTreeNode[]): void => {
      for (const node of nodes) {
        if (this.#isHidden(node)) continue;
        const id = this.#sectionOf(node);
        if (id !== null) found.push(id);
        visit(node.children() ?? []);
      }
    };
    visit(this.#tree.roots());
    return found;
  }

  /**
   * Deleted sections: directly under the trash node. Their place alone says so; `deletedAt`, which
   * Loro's undo can take back without the move or the other way round, only dates the deletion.
   */
  deleted(): SectionId[] {
    return this.#childrenOf(this.trashId);
  }

  /**
   * Sections whose creation was undone: directly under the nursery node, where they were born.
   * Redo takes them back to their place.
   */
  withdrawn(): SectionId[] {
    return this.#childrenOf(this.nurseryId);
  }

  /**
   * What the trash view lists: deleted sections, and withdrawn ones that are no longer as they were
   * born, because another device wrote into them before or after the undo (M00-10e). A withdrawn
   * section as it was born holds nothing that anyone would miss; it stays hidden.
   */
  shownInTrash(): SectionId[] {
    return [...this.deleted(), ...this.withdrawn().filter((id) => !this.#asBorn(id))];
  }

  birth(id: SectionId): Birth {
    const birth = parseBirth(this.#node(id).data.get('born'));
    if (birth === null) throw new Error(`${id} has no valid birth record`);
    return birth;
  }

  /** The peer and counter of the operation that last moved the section, as Loro records it. */
  lastMove(id: SectionId): { readonly peer: PeerID; readonly counter: number } | undefined {
    return this.#node(id).getLastMoveId();
  }

  /** Whether the section is deleted or inside a deleted one. */
  inTrash(id: SectionId): boolean {
    return this.#hiddenRootOf(id) === this.trashId;
  }

  /** Whether the section is outside the outline: deleted, withdrawn, or inside such a section. */
  isHidden(id: SectionId): boolean {
    return this.#hiddenRootOf(id) !== undefined;
  }

  #hiddenRootOf(id: SectionId): TreeID | undefined {
    for (let node = this.#node(id).parent(); node !== undefined; node = node.parent()) {
      if (this.#isHidden(node)) return node.id;
    }
    return undefined;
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

  /** The children of `parent` (null: the top level, without the hidden nodes). */
  children(parent: SectionId | null): SectionId[] {
    const nodes = parent === null ? this.#tree.roots() : (this.#node(parent).children() ?? []);
    return nodes
      .filter((node) => !this.#isHidden(node))
      .map((node) => this.#sectionOf(node) ?? this.#never());
  }

  #childrenOf(root: TreeID): SectionId[] {
    const nodes = this.#tree.getNodeByID(root)?.children() ?? [];
    return nodes.map((node) => this.#sectionOf(node) ?? this.#never());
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
    const under = (root: TreeID): SectionView[] =>
      (this.#tree.getNodeByID(root)?.children() ?? []).map(viewOf);
    return {
      sections: this.#tree
        .roots()
        .filter((node) => !this.#isHidden(node))
        .map(viewOf),
      trash: under(this.trashId),
      withdrawn: under(this.nurseryId),
    };
  }

  /** What breaks the outline's rules (outline-problems.ts); empty when nothing does. */
  problems(): string[] {
    return treeProblems(this.#tree, { trash: this.trashId, nursery: this.nurseryId });
  }

  // --- commands -------------------------------------------------------------------------------

  /**
   * A new section is born under the nursery node in a commit the undo stack ignores, and then moved
   * to its place. Undoing the creation undoes only the move: the section goes back to the nursery,
   * with whatever another device has put into it meanwhile, instead of being deleted with it
   * (M00-10c). Born under the trash node at first, it was told apart from a deleted section by its
   * missing `deletedAt` alone, and Loro's undo can move a section without restoring that key
   * (M00-10e).
   */
  createSection(id: SectionId, place: Place, title: string): void {
    const node = this.#tree.createNode(this.nurseryId);
    node.data.set('id', id);
    node.data.set('status', 'idea' satisfies SectionStatus);
    node.data.setContainer('title', new LoroText()).insert(0, title);
    node.data.set('born', { parent: place.parent, title } satisfies Birth);
    this.#nodes.set(id, node.id);
    this.doc.commit({ origin: `${SYSTEM_ORIGIN}outline.bornSection` });
    this.#tree.move(node.id, this.#parentId(place.parent), this.#index(place, id));
    this.#commit('outline.createSection');
  }

  /** Moves a section of the outline to another place in it, never below itself. */
  moveSection(id: SectionId, place: Place): void {
    if (this.isHidden(id)) throw new Error(`${id} is not in the outline`);
    this.#checkTarget(id, place.parent);
    this.#tree.move(this.#node(id).id, this.#parentId(place.parent), this.#index(place, id));
    this.#commit('outline.moveSection');
  }

  /** Deleting a section moves it under the trash node and dates it (data-model.md, invariant 6). */
  trashSection(id: SectionId, deletedAt: string): void {
    if (this.isHidden(id)) throw new Error(`${id} is not in the outline`);
    const node = this.#node(id);
    this.#tree.move(node.id, this.trashId, this.deleted().length);
    node.data.set('deletedAt', deletedAt);
    this.#commit('outline.trashSection');
  }

  /** Takes a section the trash view lists back out: a deleted one, or a withdrawn one shown there. */
  restoreSection(id: SectionId, place: Place): void {
    if (!this.shownInTrash().includes(id)) throw new Error(`${id} is not in the trash view`);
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

  /**
   * Moves the sections inside withdrawn ones back into the outline, in one commit the undo stack
   * ignores: they are another device's, or the device's own that the other device has moved since,
   * and nobody undid their creation (M00-10e). The command layer calls it after every undo, redo
   * and import, because they arrive both ways: with the undo, and with a sync after it. Each goes to
   * the end of the section the withdrawn one was born in, or of the nearest one up the chain of
   * births that is in the outline, or to the top level. Every target is chosen before anything
   * moves, so the order in which withdrawn sections are visited does not matter.
   */
  rescueStranded(): Rescue[] {
    const rescued = this.withdrawn().flatMap((from) => {
      const stranded = this.children(from);
      const to = stranded.length === 0 ? null : this.#rescueTarget(from);
      return stranded.map((section): Rescue => ({ section, from, to }));
    });
    for (const { section, to } of rescued) {
      this.#tree.move(
        this.#node(section).id,
        this.#parentId(to),
        this.#index({ parent: to, index: Number.MAX_SAFE_INTEGER }, section),
      );
    }
    if (rescued.length > 0) this.doc.commit({ origin: `${SYSTEM_ORIGIN}outline.rescueStranded` });
    return rescued;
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
   * section itself not counted. At the top level the hidden nodes are roots among the sections, so
   * the index is that of the section the new one goes before, or the end.
   */
  #index(place: Place, moving?: SectionId): number {
    const nodes =
      place.parent === null ? this.#tree.roots() : (this.#node(place.parent).children() ?? []);
    const others = nodes.filter((node) => node.data.get('id') !== moving);
    const sections = others.filter((node) => !this.#isHidden(node));
    const before = sections[Math.max(place.index, 0)];
    return before === undefined ? others.length : others.indexOf(before);
  }

  /** Whether a section holds what it was born with and nothing else: its title's words, "idea". */
  #asBorn(id: SectionId): boolean {
    const words = (title: string): string[] => titleWords(title).map(({ word }) => word);
    return (
      this.status(id) === 'idea' &&
      JSON.stringify(words(this.title(id))) === JSON.stringify(words(this.birth(id).title))
    );
  }

  /**
   * Where the sections inside a withdrawn one go. Births only point to sections that existed before,
   * so the chain ends.
   */
  #rescueTarget(withdrawn: SectionId): SectionId | null {
    let target = this.birth(withdrawn).parent;
    while (target !== null && this.isHidden(target)) target = this.birth(target).parent;
    return target;
  }

  #checkTarget(id: SectionId, parent: SectionId | null): void {
    if (parent === null) return;
    if (this.isHidden(parent)) throw new Error(`${parent} is not in the outline`);
    if (this.subtree(id).includes(parent)) throw new Error(`${parent} is inside ${id}`);
  }

  #never(): never {
    throw new Error('a node of the outline is not a section');
  }
}
