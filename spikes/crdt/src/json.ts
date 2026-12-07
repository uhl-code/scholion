// Reading a project document's JSON (`LoroDoc.toJSON()`): a canonical form to compare two states,
// and the counts a result reports.
import { countWords } from './random.ts';

/**
 * JSON with object keys sorted and bytes as hex, so that two documents with equal state give
 * equal strings, whatever order their maps list their keys in.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonical(value));
}

function canonical(value: unknown): unknown {
  if (value instanceof Uint8Array) {
    return { $bytes: Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('') };
  }
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(entries.map(([key, item]) => [key, canonical(item)]));
  }
  return value;
}

export interface DocumentStats {
  readonly sections: number;
  readonly words: {
    /** Body text of the prose, without footnotes. */
    readonly prose: number;
    readonly footnotes: number;
    readonly sketch: number;
    /** Excerpts, notes, comments, the inbox, titles and key statements. */
    readonly other: number;
  };
  readonly paragraphs: number;
  readonly footnotes: number;
  readonly citations: number;
  readonly formulas: number;
  readonly sketchBlocks: number;
  readonly sentences: {
    readonly active: number;
    readonly deleted: number;
    readonly versions: number;
  };
  readonly sources: number;
  readonly excerpts: number;
  readonly notes: number;
  readonly comments: number;
  readonly inbox: number;
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const record = (value: unknown): Json => (isObject(value) ? value : {});

/** Words of every string anywhere below `value`. */
function wordsIn(value: unknown): number {
  if (typeof value === 'string') return countWords(value);
  if (Array.isArray(value)) return value.reduce<number>((sum, item) => sum + wordsIn(item), 0);
  if (isObject(value)) {
    return Object.values(value).reduce<number>((sum, item) => sum + wordsIn(item), 0);
  }
  return 0;
}

/** Words of a ProseMirror document: the strings in its `children` lists, never names or attributes. */
function wordsOfDocument(node: unknown): number {
  const { children } = record(node);
  if (!Array.isArray(children)) return 0;
  return children.reduce<number>(
    (sum, child) => sum + (typeof child === 'string' ? countWords(child) : wordsOfDocument(child)),
    0,
  );
}

export function documentStats(json: unknown): DocumentStats {
  const doc = record(json);
  const counts = {
    prose: 0,
    footnoteWords: 0,
    sketch: 0,
    paragraphs: 0,
    footnotes: 0,
    citations: 0,
    formulas: 0,
    sketchBlocks: 0,
  };

  // The text of a ProseMirror document is in the strings of its `children` lists.
  const walkProse = (node: unknown, inFootnote: boolean): void => {
    const { nodeName, children } = record(node);
    if (nodeName === 'footnote') counts.footnotes++;
    if (nodeName === 'citation') counts.citations++;
    if (nodeName === 'math_inline' || nodeName === 'math_display') counts.formulas++;
    if (nodeName === 'paragraph' && !inFootnote) counts.paragraphs++;
    if (!Array.isArray(children)) return;
    for (const child of children) {
      if (typeof child === 'string') {
        if (inFootnote) counts.footnoteWords += countWords(child);
        else counts.prose += countWords(child);
      } else {
        walkProse(child, inFootnote || nodeName === 'footnote');
      }
    }
  };
  const walkSketch = (node: unknown): void => {
    const { nodeName, children } = record(node);
    if (nodeName === 'block') counts.sketchBlocks++;
    if (!Array.isArray(children)) return;
    for (const child of children) {
      if (typeof child === 'string') counts.sketch += countWords(child);
      else walkSketch(child);
    }
  };

  let sections = 0;
  let titles = 0;
  const walkOutline = (nodes: unknown): void => {
    if (!Array.isArray(nodes)) return;
    for (const node of nodes) {
      const { meta, children } = record(node);
      const data = record(meta);
      if (typeof data['id'] === 'string' && data['id'].startsWith('sec-')) {
        sections++;
        titles += wordsIn(data['title']) + wordsIn(data['keyStatement']);
      }
      walkOutline(children);
    }
  };
  walkOutline(doc['outline']);

  let notesText = 0;
  for (const [key, value] of Object.entries(doc)) {
    if (key.startsWith('prose:')) walkProse(value, false);
    else if (key.startsWith('sketch:')) walkSketch(value);
    else if (key.startsWith('note:')) notesText += wordsOfDocument(value);
  }

  const ledger = Object.values(record(doc['ledger'])).map(record);
  const textOf = (map: unknown, field: string): number =>
    Object.values(record(map)).reduce<number>((sum, item) => sum + wordsIn(record(item)[field]), 0);
  const inbox = Array.isArray(doc['inbox']) ? doc['inbox'] : [];

  return {
    sections,
    words: {
      prose: counts.prose,
      footnotes: counts.footnoteWords,
      sketch: counts.sketch,
      other:
        titles +
        notesText +
        textOf(doc['excerpts'], 'text') +
        textOf(doc['excerpts'], 'comment') +
        textOf(doc['comments'], 'text') +
        inbox.reduce<number>((sum, item) => sum + wordsIn(record(item)['text']), 0),
    },
    paragraphs: counts.paragraphs,
    footnotes: counts.footnotes,
    citations: counts.citations,
    formulas: counts.formulas,
    sketchBlocks: counts.sketchBlocks,
    sentences: {
      active: ledger.filter((entry) => entry['status'] === 'active').length,
      deleted: ledger.filter((entry) => entry['status'] === 'deleted').length,
      versions: ledger.reduce<number>(
        (sum, entry) => sum + (Array.isArray(entry['versions']) ? entry['versions'].length : 0),
        0,
      ),
    },
    sources: Object.keys(record(doc['sources'])).length,
    excerpts: Object.keys(record(doc['excerpts'])).length,
    notes: Object.keys(record(doc['notes'])).length,
    comments: Object.keys(record(doc['comments'])).length,
    inbox: inbox.length,
  };
}
