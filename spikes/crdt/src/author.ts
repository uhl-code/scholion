// What one author does to a project document, as the app's commands will do it (data-model.md,
// versioning.md): sections in the outline tree, sketch blocks, prose drafted and revised sentence by
// sentence (prose.ts) with footnotes, citations and formulas, the sentence ledger, sources,
// excerpts, notes, comments and the inbox (records.ts). Text is typed word by word with a commit every few words; Loro merges
// such runs as it merges keystrokes, so the history has the shape typing gives it.
//
// The author keeps a shadow of the document (positions, sentence texts, container IDs) as plain
// data, so that a second device can take a copy of it and edit its own fork of the document.
import {
  type ContainerID,
  encodeFrontiers,
  type LoroDoc,
  LoroMap,
  LoroText,
  type LoroTree,
  type TreeID,
} from 'loro-crdt/web';
import { type Handles, insertNode, insertTextRun, rootNode } from './doc.ts';
import { type Random, sentenceWords, word } from './random.ts';

export interface Sentence {
  readonly id: string;
  /** With its closing full stop and one trailing space. */
  text: string;
}
/** A run of text between inline nodes: one LoroText. */
export interface Run {
  readonly kind: 'run';
  readonly text: ContainerID;
  readonly sentences: Sentence[];
}
export interface Atom {
  readonly kind: 'atom';
}
export interface Paragraph {
  readonly kind: 'paragraph';
  readonly id: string;
  readonly children: ContainerID;
  readonly parts: (Run | Atom)[];
}
export interface DisplayMath {
  readonly kind: 'math';
}
interface Block {
  readonly id: string;
  readonly kind: string;
  text: ContainerID;
  content: string;
}
export interface Section {
  readonly id: string;
  readonly node: TreeID;
  readonly level: 1 | 2 | 3;
  readonly data: ContainerID;
  readonly title: ContainerID;
  titleText: string;
  readonly prose: ContainerID;
  readonly items: (Paragraph | DisplayMath)[];
  readonly sketch: ContainerID;
  readonly blocks: Block[];
}
export interface Shadow {
  readonly sections: Section[];
  readonly sources: string[];
  readonly paragraphs: string[];
  readonly comments: string[];
}

export interface Device {
  readonly id: string;
  readonly doc: LoroDoc;
  readonly handles: Handles;
  readonly shadow: Shadow;
  peer: bigint;
  /** Unix seconds of the last commit. */
  time: number;
}

const BLOCK_KINDS = ['claim', 'question', 'evidence', 'counter', 'note', 'source'];
const STATUSES = ['idea', 'sketched', 'drafted', 'revised', 'final'];

export const pieces = (words: readonly string[], fullStop: boolean): string[] =>
  words.map((item, index) => (fullStop && index === words.length - 1 ? `${item}. ` : `${item} `));

export class Author {
  readonly device: Device;
  readonly #random: Random;
  readonly #tree: LoroTree;
  #sessionStart = 0;
  #sessionWords = 0;

  constructor(random: Random, device: Device) {
    this.#random = random;
    this.device = device;
    this.#tree = device.doc.getTree('outline');
  }

  get #now(): string {
    return new Date(this.device.time * 1000).toISOString();
  }

  commit(): void {
    this.device.time += this.#random.int(2, 20);
    this.device.doc.commit({ timestamp: this.device.time });
  }

  /** Types `parts` at `offset`, committing after every 2–6 words; returns what was typed. */
  type(text: LoroText, offset: number, parts: readonly string[]): string {
    let typed = '';
    let burst = this.#random.int(2, 6);
    for (const part of parts) {
      text.insert(offset + typed.length, part);
      typed += part;
      this.#sessionWords++;
      if (--burst === 0) {
        this.commit();
        burst = this.#random.int(2, 6);
      }
    }
    return typed;
  }

  #typeNew(text: LoroText, words: number, fullStop = true): string {
    return this.type(text, 0, pieces(sentenceWords(this.#random, words), fullStop));
  }

  /** A new editing session: a fresh peer ID, as data-model.md requires for every session. */
  startSession(at: number): void {
    this.commit();
    this.device.peer = this.#random.peer();
    this.device.doc.setPeerId(this.device.peer);
    this.device.time = Math.max(at, this.device.time);
    this.#sessionStart = this.device.time;
    this.#sessionWords = 0;
  }

  /** Ends a session with its focus record and the day's automatic snapshot record. */
  endSession(deviceId: string): void {
    const { doc } = this.device;
    doc.getList('sessions').push({
      start: new Date(this.#sessionStart * 1000).toISOString(),
      end: this.#now,
      device: deviceId,
      words: this.#sessionWords,
    });
    this.commit();
    doc.getMap('snapshots').set(this.#random.id('snp'), {
      name: '',
      note: '',
      auto: true,
      reason: 'daily',
      frontiers: encodeFrontiers(doc.frontiers()),
      createdAt: this.#now,
      device: deviceId,
    });
    this.commit();
  }

  createProject(pages: number): void {
    const { doc } = this.device;
    const meta = doc.getMap('meta');
    meta.set('formatVersion', 1);
    meta.set('projectId', this.#random.id('prj'));
    meta.set('title', sentenceWords(this.#random, 6).join(' '));
    meta.set('createdAt', this.#now);
    meta.set('contentLang', 'de');
    meta.set('packIds', ['law-de']);
    const settings = meta.setContainer('settings', new LoroMap());
    settings.set('numbering', 'decimal');
    const trash = this.#tree.createNode();
    trash.data.set('id', 'trash');
    meta.set('trashRootId', trash.id);
    const brief = doc.getMap('brief');
    this.#typeNew(brief.setContainer('question', new LoroText()), this.#random.int(10, 25));
    this.#typeNew(brief.setContainer('thesis', new LoroText()), this.#random.int(15, 40));
    this.#typeNew(brief.setContainer('scope', new LoroText()), this.#random.int(10, 30));
    brief.set('audience', 'Fachpublikum');
    brief.set('wordLimit', pages * 350);
    brief.set('pageLimit', pages);
    brief.set('citationStyleId', 'juristische-zitierweise');
    this.commit();
  }

  createSection(level: 1 | 2 | 3, parent: Section | null): Section {
    const parentNode = parent?.node;
    const index = parentNode === undefined ? undefined : this.#childCount(parentNode);
    const node = this.#tree.createNode(parentNode, index);
    const id = this.#random.id('sec');
    const data = node.data;
    data.set('id', id);
    const title = data.setContainer('title', new LoroText());
    const titleText = this.#typeNew(title, this.#random.int(2, 8), false);
    data.set('kind', 'section');
    data.set('status', 'idea');
    data.set('targetWords', null);
    this.#typeNew(data.setContainer('keyStatement', new LoroText()), this.#random.int(8, 20));
    data.set('collapsed', false);
    const prose = rootNode(this.device.doc, `prose:${id}`);
    const sketch = rootNode(this.device.doc, `sketch:${id}`);
    this.commit();
    const section: Section = {
      id,
      node: node.id,
      level,
      data: data.id,
      title: title.id,
      titleText,
      prose: prose.children.id,
      items: [],
      sketch: sketch.children.id,
      blocks: [],
    };
    this.device.shadow.sections.push(section);
    return section;
  }

  #childCount(node: TreeID): number {
    return this.#tree.getNodeByID(node)?.children()?.length ?? 0;
  }

  #insertBlock(section: Section, index: number, block: Pick<Block, 'id' | 'kind'>): LoroText {
    const list = this.device.handles.list(section.sketch);
    const node = insertNode(list, index, 'block', { id: block.id, kind: block.kind });
    const paragraph = insertNode(node.children, 0, 'paragraph', {});
    return insertTextRun(paragraph.children, 0);
  }

  addBlock(section: Section): void {
    const block = { id: this.#random.id('blk'), kind: this.#random.pick(BLOCK_KINDS) };
    const index = this.#random.int(0, section.blocks.length);
    const text = this.#insertBlock(section, index, block);
    const content = this.#typeNew(text, this.#random.int(8, 45));
    section.blocks.splice(index, 0, { ...block, text: text.id, content });
    this.commit();
  }

  /** Types into a sketch block, at its end or inside, as an author refining a thought. */
  editBlock(section?: Section): boolean {
    const target = section ?? this.#random.pick(this.device.shadow.sections);
    if (target.blocks.length === 0) return false;
    const block = this.#random.pick(target.blocks);
    const offset = this.#random.chance(0.6) ? block.content.length : 0;
    const typed = this.type(
      this.device.handles.text(block.text),
      offset,
      pieces(sentenceWords(this.#random, this.#random.int(3, 15)), true),
    );
    block.content = block.content.slice(0, offset) + typed + block.content.slice(offset);
    this.commit();
    return true;
  }

  /**
   * Drags a sketch block elsewhere in its section. ProseMirror sees a deletion and an insertion,
   * and loro-prosemirror writes them so: a new node with a copy of the text. Identity stays in
   * the block's `id` attribute; the outline tree, not this list, moves sections without copies.
   */
  moveBlock(): boolean {
    const candidates = this.device.shadow.sections.filter((section) => section.blocks.length > 1);
    if (candidates.length === 0) return false;
    const section = this.#random.pick(candidates);
    const from = this.#random.int(0, section.blocks.length - 1);
    const [block] = section.blocks.splice(from, 1);
    if (block === undefined) return false;
    this.device.handles.list(section.sketch).delete(from, 1);
    const to = this.#random.int(0, section.blocks.length);
    const text = this.#insertBlock(section, to, block);
    text.insert(0, block.content);
    section.blocks.splice(to, 0, { ...block, text: text.id });
    this.commit();
    return true;
  }

  moveSection(): boolean {
    const { sections } = this.device.shadow;
    const movable = sections.filter((section) => section.level > 1);
    if (movable.length === 0) return false;
    const section = this.#random.pick(movable);
    // One level up holds only parents, never descendants, so a move cannot make a cycle.
    const parents = sections.filter((candidate) => candidate.level === section.level - 1);
    const parent = this.#random.pick(parents);
    this.#tree.move(section.node, parent.node, this.#random.int(0, this.#childCount(parent.node)));
    this.commit();
    return true;
  }

  renameSection(): boolean {
    const section = this.#random.pick(this.device.shadow.sections);
    const text = this.device.handles.text(section.title);
    const words = section.titleText.trimEnd().split(' ');
    const start = this.#random.int(0, words.length - 1);
    const count = this.#random.int(1, words.length - start);
    const offset = words.slice(0, start).join(' ').length + (start > 0 ? 1 : 0);
    const removed = words.slice(start, start + count).join(' ').length;
    text.delete(offset, Math.min(removed, section.titleText.length - offset));
    const replacement = Array.from({ length: this.#random.int(1, 3) }, () => word(this.#random));
    const typed = this.type(text, offset, [replacement.join(' ')]);
    section.titleText =
      section.titleText.slice(0, offset) + typed + section.titleText.slice(offset + removed);
    this.commit();
    return true;
  }

  setStatus(): boolean {
    const section = this.#random.pick(this.device.shadow.sections);
    this.device.handles.map(section.data).set('status', this.#random.pick(STATUSES));
    this.commit();
    return true;
  }

  /** Types a new text of `words` words: for records kept elsewhere (records.ts). */
  typeNew(text: LoroText, words: number, fullStop = true): string {
    return this.#typeNew(text, words, fullStop);
  }

  get random(): Random {
    return this.#random;
  }

  get now(): string {
    return this.#now;
  }
}
