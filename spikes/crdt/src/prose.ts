// Prose as an author drafts and revises it, sentence by sentence (versioning.md): paragraphs with
// footnotes, citations and formulas between runs of text, marks, revisions and deletions, and the
// sentence ledger — a record per sentence with a cursor at its first character and its versions,
// and `ledgerIndex`, each paragraph's sentence IDs in order.
import { LoroList, LoroMap, type LoroText } from 'loro-crdt/web';
import {
  type Author,
  type DisplayMath,
  type Paragraph,
  pieces,
  type Run,
  type Section,
  type Sentence,
} from './author.ts';
import { insertNode, insertTextRun } from './doc.ts';
import { countWords, sentenceWords, word } from './random.ts';

/** Chances per drafted sentence, chosen so that a page has about 3 footnotes (law, history). */
const PER_SENTENCE = { footnote: 0.16, citation: 0.2, inlineMath: 0.016, mark: 0.1 };

const runLength = (sentences: readonly Sentence[], before = sentences.length): number =>
  sentences.slice(0, before).reduce((sum, sentence) => sum + sentence.text.length, 0);

const isParagraph = (item: Paragraph | DisplayMath): item is Paragraph => item.kind === 'paragraph';

interface SentenceAt {
  readonly section: Section;
  readonly paragraph: Paragraph;
  readonly run: Run;
  readonly index: number;
}

/** Drafts a paragraph of about `words` words at the end of the section; returns its words. */
export function draftParagraph(author: Author, section: Section, words: number): number {
  const list = author.device.handles.list(section.prose);
  if (author.random.chance(0.03)) {
    insertNode(list, section.items.length, 'math_display', { latex: '\\sum_{i=1}^{n} x_i^2' });
    section.items.push({ kind: 'math' });
  }
  const id = author.random.id('par');
  const node = insertNode(list, section.items.length, 'paragraph', { id });
  const paragraph: Paragraph = { kind: 'paragraph', id, children: node.children.id, parts: [] };
  section.items.push(paragraph);
  author.device.shadow.paragraphs.push(id);
  let typed = 0;
  while (typed < words) typed += draftSentence(author, paragraph);
  return typed;
}

/** Drafts one sentence at the end of the paragraph, records it in the ledger; returns its words. */
export function draftSentence(author: Author, paragraph: Paragraph): number {
  const children = author.device.handles.list(paragraph.children);
  let run = paragraph.parts.at(-1);
  if (run?.kind !== 'run') {
    const text = insertTextRun(children, paragraph.parts.length);
    run = { kind: 'run', text: text.id, sentences: [] };
    paragraph.parts.push(run);
  }
  const text = author.device.handles.text(run.text);
  const offset = runLength(run.sentences);
  const words = sentenceWords(author.random);
  const sentence: Sentence = {
    id: author.random.id('snt'),
    text: author.type(text, offset, pieces(words, true)),
  };
  run.sentences.push(sentence);
  recordSentence(author, paragraph, run, run.sentences.length - 1, text, offset);
  if (author.random.chance(PER_SENTENCE.mark)) mark(author, text, offset, sentence.text);
  maybeInline(author, paragraph, children);
  author.commit();
  return words.length;
}

/** A footnote, citation or formula after the sentence; the next sentence starts a new run. */
function maybeInline(author: Author, paragraph: Paragraph, children: LoroList): void {
  const at = paragraph.parts.length;
  if (author.random.chance(PER_SENTENCE.footnote)) {
    const footnote = insertNode(children, at, 'footnote', { id: author.random.id('fnt') });
    const inner = insertNode(footnote.children, 0, 'paragraph', {});
    author.typeNew(insertTextRun(inner.children, 0), author.random.int(6, 40));
  } else if (author.random.chance(PER_SENTENCE.citation)) {
    const { sources } = author.device.shadow;
    insertNode(children, at, 'citation', {
      sourceId: sources.length > 0 ? author.random.pick(sources) : author.random.id('src'),
      locator: `Rn. ${String(author.random.int(1, 120))}`,
      prefix: author.random.chance(0.5) ? 'vgl.' : '',
    });
  } else if (author.random.chance(PER_SENTENCE.inlineMath)) {
    insertNode(children, at, 'math_inline', { latex: 'x_{i}^{2} + \\alpha' });
  } else {
    return;
  }
  paragraph.parts.push({ kind: 'atom' });
}

function mark(author: Author, text: LoroText, sentenceOffset: number, sentence: string): void {
  const words = sentence.trimEnd().split(' ');
  const index = author.random.int(0, words.length - 1);
  const start = sentenceOffset + words.slice(0, index).join(' ').length + (index > 0 ? 1 : 0);
  const end = start + (words[index] ?? '').length;
  text.mark({ start, end }, author.random.chance(0.8) ? 'em' : 'strong', true);
}

/** A random sentence: in `section` if given, else anywhere in the prose. */
function pickSentence(author: Author, section?: Section): SentenceAt | undefined {
  const { sections } = author.device.shadow;
  for (let attempt = 0; attempt < 12; attempt++) {
    const where = section ?? author.random.pick(sections);
    const paragraphs = where.items.filter(isParagraph);
    if (paragraphs.length === 0) continue;
    const paragraph = author.random.pick(paragraphs);
    const runs = paragraph.parts.filter(
      (part): part is Run => part.kind === 'run' && part.sentences.length > 0,
    );
    if (runs.length === 0) continue;
    const run = author.random.pick(runs);
    return {
      section: where,
      paragraph,
      run,
      index: author.random.int(0, run.sentences.length - 1),
    };
  }
  return undefined;
}

/** Replaces a few words inside a sentence (never its last word) and records a version. */
export function reviseSentence(author: Author, section?: Section): boolean {
  const at = pickSentence(author, section);
  const sentence = at?.run.sentences[at.index];
  if (at === undefined || sentence === undefined) return false;
  const words = sentence.text.trimEnd().split(' ');
  if (words.length < 3) return false;
  const first = author.random.int(0, words.length - 2);
  const count = author.random.int(1, Math.min(4, words.length - 1 - first));
  const before = words.slice(0, first).join(' ').length + (first > 0 ? 1 : 0);
  const removed = words.slice(first, first + count).join(' ').length + 1;
  // As many words on average as were removed, so that revising keeps the length.
  const replacement = Array.from({ length: author.random.int(1, 4) }, () => word(author.random));
  if (first === 0) {
    const [head = 'Die', ...rest] = replacement;
    replacement.splice(
      0,
      replacement.length,
      head.charAt(0).toUpperCase() + head.slice(1),
      ...rest,
    );
  }
  const start = runLength(at.run.sentences, at.index);
  const text = author.device.handles.text(at.run.text);
  text.delete(start + before, removed);
  const typed = author.type(text, start + before, pieces(replacement, false));
  sentence.text = sentence.text.slice(0, before) + typed + sentence.text.slice(before + removed);
  recordVersion(author, sentence, first === 0 ? { text, offset: start } : undefined);
  author.commit();
  return true;
}

export function deleteSentence(author: Author): boolean {
  const at = pickSentence(author);
  const sentence = at?.run.sentences[at.index];
  if (at === undefined || sentence === undefined) return false;
  const position = sentencePosition(at.paragraph, at.run, at.index);
  author.device.handles
    .text(at.run.text)
    .delete(runLength(at.run.sentences, at.index), sentence.text.length);
  at.run.sentences.splice(at.index, 1);
  const record = ledgerRecord(author, sentence.id);
  record.set('status', 'deleted');
  indexOf(author, at.paragraph).delete(position, 1);
  author.commit();
  return true;
}

export function markWords(author: Author, section?: Section): boolean {
  const at = pickSentence(author, section);
  const sentence = at?.run.sentences[at.index];
  if (at === undefined || sentence === undefined) return false;
  mark(
    author,
    author.device.handles.text(at.run.text),
    runLength(at.run.sentences, at.index),
    sentence.text,
  );
  author.commit();
  return true;
}

/** Words of a paragraph's body text, as the shadow knows them. */
export function paragraphWords(paragraph: Paragraph): number {
  return paragraph.parts.reduce(
    (sum, part) =>
      part.kind === 'run'
        ? sum + part.sentences.reduce((words, item) => words + countWords(item.text), 0)
        : sum,
    0,
  );
}

function sentencePosition(paragraph: Paragraph, run: Run, index: number): number {
  let position = index;
  for (const part of paragraph.parts) {
    if (part === run) break;
    if (part.kind === 'run') position += part.sentences.length;
  }
  return position;
}

function indexOf(author: Author, paragraph: Paragraph): LoroList {
  // Mergeable: when two devices create a paragraph's list at once, Loro merges both instead of
  // letting one hide the other (deprecation note on getOrCreateContainer, loro-crdt 1.20.0).
  return author.device.doc.getMap('ledgerIndex').ensureMergeableList(paragraph.id);
}

function ledgerRecord(author: Author, id: string): LoroMap {
  const record: unknown = author.device.doc.getMap('ledger').get(id);
  if (!(record instanceof LoroMap)) throw new Error(`no ledger record ${id}`);
  return record as LoroMap;
}

function anchor(text: LoroText, offset: number): Uint8Array {
  return text.getCursor(offset)?.encode() ?? new Uint8Array();
}

function recordSentence(
  author: Author,
  paragraph: Paragraph,
  run: Run,
  index: number,
  text: LoroText,
  offset: number,
): void {
  const sentence = run.sentences[index];
  if (sentence === undefined) return;
  const record = author.device.doc.getMap('ledger').setContainer(sentence.id, new LoroMap());
  record.set('id', sentence.id);
  record.set('blockId', paragraph.id);
  record.set('status', 'active');
  record.set('anchor', anchor(text, offset));
  record.set('createdAt', author.now);
  record.setContainer('versions', new LoroList()).push(version(author, sentence));
  indexOf(author, paragraph).insert(sentencePosition(paragraph, run, index), sentence.id);
}

function version(author: Author, sentence: Sentence): Record<string, string> {
  return { t: author.now, text: sentence.text.trimEnd(), src: 'typed', dev: author.device.id };
}

function recordVersion(
  author: Author,
  sentence: Sentence,
  anchorAt?: { text: LoroText; offset: number },
): void {
  const record = ledgerRecord(author, sentence.id);
  const versions = record.get('versions');
  if (versions instanceof LoroList) versions.push(version(author, sentence));
  if (anchorAt !== undefined) record.set('anchor', anchor(anchorAt.text, anchorAt.offset));
}
