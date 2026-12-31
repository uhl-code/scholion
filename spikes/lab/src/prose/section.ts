// The section the typing measurement writes in (M00-11a): 20,000 words of the generator's academic
// German in paragraphs of about 120 words, with the footnotes, citations, formulas and marks per
// sentence of M00-10 (spikes/crdt/src/prose.ts), stored in Loro as loro-prosemirror stores a
// ProseMirror document (spikes/crdt/src/doc.ts). The same seed writes the same section everywhere.
import {
  countWords,
  createRandom,
  insertNode,
  insertTextRun,
  type Random,
  rootNode,
  sentenceWords,
} from '@scholion/spike-crdt';
import {
  ATOM,
  ATOM_CHARACTER,
  type Attributes,
  configureText,
  markNames,
  type NameMark,
  PARAGRAPH,
  PARAGRAPH_CHARACTER,
} from '@scholion/spike-editor/prose';
import { type ContainerID, LoroDoc, LoroList, LoroMap, LoroText } from 'loro-crdt/web';

/** The section of ADR-0003's typing criterion. */
export const SECTION_WORDS = 20_000;
const PARAGRAPH_WORDS = { min: 60, max: 180 };
const PER_SENTENCE = { footnote: 0.16, citation: 0.2, inlineMath: 0.016, mark: 0.1 };

export interface SectionStats {
  /** Words of the running text, without footnotes. */
  readonly words: number;
  readonly paragraphs: number;
  readonly footnotes: number;
  readonly citations: number;
  readonly formulas: number;
  readonly marks: number;
}

type Counts = { -readonly [Key in keyof SectionStats]: SectionStats[Key] };

function markWord(random: Random, text: LoroText, start: number, sentence: string): void {
  const words = sentence.trimEnd().split(' ');
  const index = random.int(0, words.length - 1);
  const from = start + words.slice(0, index).join(' ').length + (index > 0 ? 1 : 0);
  const mark = random.chance(0.8) ? 'italic' : 'bold';
  // The value loro-prosemirror writes for a mark without attributes.
  text.mark({ start: from, end: from + (words[index] ?? '').length }, mark, {});
}

/** The inline node after a sentence, if any; the next sentence then starts a new run of text. */
function insertAtom(random: Random, children: LoroList, counts: Counts): boolean {
  const at = children.length;
  if (random.chance(PER_SENTENCE.footnote)) {
    const footnote = insertNode(children, at, 'footnote', { id: random.id('fnt') });
    const words = sentenceWords(random, random.int(6, 40));
    insertTextRun(footnote.children, 0).insert(0, `${words.join(' ')}.`);
    counts.footnotes += 1;
  } else if (random.chance(PER_SENTENCE.citation)) {
    const locator = `Rn. ${String(random.int(1, 120))}`;
    const prefix = random.chance(0.5) ? 'vgl.' : '';
    insertNode(children, at, 'citation', {
      refs: [{ sourceId: random.id('src'), locator, prefix }],
      mode: 'normal',
    });
    counts.citations += 1;
  } else if (random.chance(PER_SENTENCE.inlineMath)) {
    insertNode(children, at, 'mathInline', { tex: 'x_{i}^{2} + \\alpha' });
    counts.formulas += 1;
  } else {
    return false;
  }
  return true;
}

function writeParagraph(random: Random, children: LoroList, counts: Counts): void {
  const wanted = random.int(PARAGRAPH_WORDS.min, PARAGRAPH_WORDS.max);
  let run: LoroText | undefined;
  for (let written = 0; written < wanted;) {
    const sentence = `${sentenceWords(random).join(' ')}. `;
    run ??= insertTextRun(children, children.length);
    const start = run.length;
    run.insert(start, sentence);
    if (random.chance(PER_SENTENCE.mark)) {
      markWord(random, run, start, sentence);
      counts.marks += 1;
    }
    const words = countWords(sentence);
    written += words;
    counts.words += words;
    if (insertAtom(random, children, counts)) run = undefined;
  }
}

/** Writes the section into the root map `name` and commits it; returns the map and what it holds. */
export function writeSection(
  doc: LoroDoc,
  name: string,
  words = SECTION_WORDS,
  seed = 20_261_221,
): { readonly containerId: ContainerID; readonly stats: SectionStats } {
  const random = createRandom(seed);
  // As loro-prosemirror configures the marks of a schema whose marks grow when typed at.
  doc.configTextStyle({ bold: { expand: 'after' }, italic: { expand: 'after' } });
  const root = rootNode(doc, name);
  const counts: Counts = {
    words: 0,
    paragraphs: 0,
    footnotes: 0,
    citations: 0,
    formulas: 0,
    marks: 0,
  };
  while (counts.words < words) {
    const paragraph = insertNode(root.children, counts.paragraphs, 'paragraph', {
      id: random.id('par'),
    });
    counts.paragraphs += 1;
    writeParagraph(random, paragraph.children, counts);
  }
  doc.commit();
  return { containerId: root.map.id, stats: counts };
}

interface Run {
  readonly insert: string;
  readonly attributes?: Attributes;
}

/** The nodes below one of loro-prosemirror's; a run of text is a LoroText. */
function childrenOf(node: LoroMap): (LoroMap | LoroText)[] {
  const children = node.get('children');
  return children instanceof LoroList
    ? children.toArray().filter((child) => child instanceof LoroMap || child instanceof LoroText)
    : [];
}

const attributesOf = (node: LoroMap): Attributes => {
  const attributes = node.get('attributes');
  return attributes instanceof LoroMap ? (attributes.toJSON() as Attributes) : {};
};

function runOf(child: LoroMap | LoroText, nameMark: NameMark): Run[] {
  if (child instanceof LoroMap) {
    const atom = { type: child.get('nodeName') as string, ...attributesOf(child) };
    return [{ insert: ATOM_CHARACTER, attributes: { [nameMark(ATOM)]: atom } }];
  }
  return child.toDelta().map(({ insert = '', attributes = {} }) => ({
    insert,
    attributes: Object.fromEntries(Object.keys(attributes).map((mark) => [mark, true])),
  }));
}

/**
 * The same section as one Loro text (M00-11k), in a document of its own; a footnote is one character
 * of it, without its words.
 */
export function sectionAsText(tree: LoroDoc, name: string): { doc: LoroDoc; text: LoroText } {
  const doc = new LoroDoc();
  configureText(doc);
  const text = doc.getText(name);
  const nameMark = markNames(doc);
  text.applyDelta(
    childrenOf(tree.getMap(name)).flatMap((paragraph): Run[] =>
      paragraph instanceof LoroMap
        ? [
            {
              insert: PARAGRAPH_CHARACTER,
              attributes: { [nameMark(PARAGRAPH)]: attributesOf(paragraph) },
            },
            ...childrenOf(paragraph).flatMap((child) => runOf(child, nameMark)),
          ]
        : [],
    ),
  );
  doc.commit();
  return { doc, text };
}

/** The words of a section stored as one text: without the characters of paragraphs and atoms. */
export const wordsOf = (text: LoroText): string =>
  text.toString().replaceAll(PARAGRAPH_CHARACTER, '').replaceAll(ATOM_CHARACTER, '');
