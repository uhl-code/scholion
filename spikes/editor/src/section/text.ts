// A section of prose as one Loro text (M00-11k, ADR-0004). loro-prosemirror keeps a tree of maps,
// lists and texts and loses words when two devices change its shape at once; here the shape is made
// of characters, which Loro merges one by one:
//
// - a paragraph starts with a line feed that carries a mark `p:…`, the paragraph's attributes; Enter
//   inserts one, joining two paragraphs deletes the second one's;
// - a citation, footnote or formula is one object replacement character with a mark `atom:…`;
// - bold and italic are marks of the same name.
//
// The mark decides, not the character: a pasted line feed without it is text. And the character
// decides, too: when one device changes a mark, or takes it away, while another inserts something
// right behind it, Loro does the same to the new characters, whatever the mark's `expand` says
// (section.test.ts). Undo of a citation or of Enter is such a case: it takes the mark away before it
// deletes the character. So every paragraph and atom has a mark with a name of its own, which what
// happens to its neighbour's does not touch; where a character has several, its own is the newest.
// A paragraph's mark counts on a line feed only. An atom's is written once, with the atom: one that
// changes is replaced by a new character, or its neighbour could end up as its copy.
//
// Text in front of the first line feed belongs to a paragraph without attributes. It exists while a
// section is empty, and where an undo took away the line feed another device relied on.
import type { Attrs, Mark, Node, Schema } from '@tiptap/pm/model';
import type { Delta, LoroDoc, LoroText, Value } from 'loro-crdt/web';

export const PARAGRAPH = 'p';
export const ATOM = 'atom';
export const PARAGRAPH_CHARACTER = '\n';
export const ATOM_CHARACTER = '\uFFFC';

const TEXT_STYLES = {
  [PARAGRAPH]: { expand: 'none' },
  [ATOM]: { expand: 'none' },
  bold: { expand: 'after' },
  italic: { expand: 'after' },
} as const;

/** What a mark is about: `atom` for `atom:…`. Loro looks its style up the same way. */
const kindOf = (name: string): string => name.split(':', 1)[0] ?? name;

export const isMarkOf = (kind: string, name: string): boolean => kindOf(name) === kind;

/** The marks this version writes; of all others it says nothing (write.ts). */
export const isKnownMark = (name: string): boolean => Object.hasOwn(TEXT_STYLES, kindOf(name));

/** Names the mark of a new paragraph or atom. */
export type NameMark = (kind: string) => string;

/**
 * Names that no other mark of the document has, a later one sorting behind an earlier one: how much
 * the device knew when it wrote the mark, and the device.
 */
export function markNames(doc: LoroDoc): NameMark {
  let last = -1;
  return (kind) => {
    const known = [...doc.oplogVersion().toJSON().values()].reduce((sum, count) => sum + count, 0);
    last = Math.max(last + 1, known + doc.getPendingTxnLength());
    return `${kind}:${last.toString(36).padStart(8, '0')}-${doc.peerId.toString(36)}`;
  };
}

/** For every document, the same on every device. */
export function configureText(doc: LoroDoc): void {
  doc.configTextStyle(TEXT_STYLES);
  // Loro throws at a mark it has no style for, so also at one that a newer version wrote.
  doc.configDefaultTextStyle({ expand: 'none' });
}

export type TextDelta = Delta<string>;
export type Attributes = Record<string, Value>;

/** The name of a character's own mark of a kind, among those its neighbours left on it. */
export const ownMark = (stored: Attributes, kind: string): string | undefined =>
  Object.keys(stored)
    .filter((name) => kindOf(name) === kind && isRecord(stored[name]))
    .sort()
    .at(-1);

/** What Loro has at a character, with its own paragraph's or atom's mark as `p` or `atom`. */
export function readAttributes(stored: Attributes): Attributes {
  // As entries: Loro makes the value of a mark called `__proto__` the prototype, left behind here.
  const attributes = Object.entries(stored).filter(
    ([name]) => ![PARAGRAPH, ATOM].includes(kindOf(name)),
  );
  for (const kind of [PARAGRAPH, ATOM]) {
    const name = ownMark(stored, kind);
    if (name !== undefined) attributes.push([kind, stored[name] ?? null]);
  }
  return Object.fromEntries(attributes);
}

/** Characters that share their attributes, a paragraph's as `p` and an atom's as `atom`. */
export interface Run {
  readonly insert: string;
  readonly attributes: Attributes;
}

export const isRecord = (value: unknown): value is Attributes =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isParagraph = ({ insert, attributes }: Run): boolean =>
  insert === PARAGRAPH_CHARACTER && isRecord(attributes[PARAGRAPH]);
export const isAtom = ({ insert, attributes }: Run): boolean =>
  insert === ATOM_CHARACTER && isRecord(attributes[ATOM]);

/** Splits the run of a delta so that every paragraph and every atom is a run of its own. */
export function* runsOf(insert: string, told: Attributes = {}): Generator<Run> {
  const attributes = readAttributes(told);
  const special = [
    ...(isRecord(attributes[PARAGRAPH]) ? [PARAGRAPH_CHARACTER] : []),
    ...(isRecord(attributes[ATOM]) ? [ATOM_CHARACTER] : []),
  ];
  let from = 0;
  for (let index = 0; special.length > 0 && index < insert.length; index += 1) {
    if (!special.includes(insert.charAt(index))) continue;
    if (index > from) yield { insert: insert.slice(from, index), attributes };
    yield { insert: insert.charAt(index), attributes };
    from = index + 1;
  }
  if (from < insert.length) yield { insert: insert.slice(from), attributes };
}

/** The attributes of a paragraph node; whatever else a newer version wrote stays in Loro. */
export function paragraphAttrs(value: unknown): Attrs {
  const id = isRecord(value) ? value['id'] : undefined;
  return { id: typeof id === 'string' ? id : '' };
}

/** What the attributes of each atom must be to be drawn; other devices and versions write them too. */
const ATOMS = new Map<unknown, (attrs: Attributes) => boolean>([
  [
    'citation',
    ({ refs, mode }) => Array.isArray(refs) && ['undefined', 'string'].includes(typeof mode),
  ],
  ['footnote', ({ id }) => typeof id === 'string'],
  ['mathInline', ({ tex }) => typeof tex === 'string'],
]);

/** Far more than any atom needs, and little enough for everything that walks a value by recursion. */
const MAX_DEPTH = 32;
const isShallow = (value: Value, depth = MAX_DEPTH): boolean =>
  typeof value !== 'object' ||
  value === null ||
  (depth > 0 && Object.values(value).every((inner) => isShallow(inner, depth - 1)));

/** One this version does not know or cannot read is shown as such, and written nowhere but moved. */
export function atomNode(schema: Schema, value: Value): Node {
  // Nested deeper it stays in Loro, but the editor cannot carry it, so that cutting it loses it.
  if (!isShallow(value)) return schema.node('unknown');
  if (isRecord(value)) {
    const { type, ...attrs } = value;
    if (typeof type === 'string' && ATOMS.get(type)?.(attrs)) return schema.node(type, attrs);
  }
  return schema.node('unknown', { raw: value });
}

const atomValue = (node: Node): Value =>
  node.type.name === 'unknown'
    ? (node.attrs['raw'] as Value)
    : { type: node.type.name, ...node.attrs };

/** The marks this version knows; Loro keeps the others. */
export const marksOf = (schema: Schema, attributes: Attributes): readonly Mark[] =>
  Object.values(schema.marks)
    .filter(({ name }) => attributes[name] === true)
    .map((type) => type.create());

export const inlineNode = (schema: Schema, run: Run): Node =>
  isAtom(run)
    ? atomNode(schema, run.attributes[ATOM]).mark(marksOf(schema, run.attributes))
    : schema.text(run.insert, marksOf(schema, run.attributes));

export interface Section {
  readonly doc: Node;
  /** The first paragraph has no line feed in Loro. */
  readonly bare: boolean;
}

/** The whole section. */
export function readSection(schema: Schema, delta: readonly TextDelta[]): Section {
  const paragraphs: { attrs: Attrs; content: Node[] }[] = [];
  let bare = false;
  for (const { insert, attributes } of delta) {
    if (insert === undefined) continue;
    for (const run of runsOf(insert, attributes)) {
      if (isParagraph(run)) {
        paragraphs.push({ attrs: paragraphAttrs(run.attributes[PARAGRAPH]), content: [] });
        continue;
      }
      let last = paragraphs.at(-1);
      if (last === undefined) {
        bare = true;
        last = { attrs: paragraphAttrs(undefined), content: [] };
        paragraphs.push(last);
      }
      last.content.push(inlineNode(schema, run));
    }
  }
  if (paragraphs.length === 0) {
    bare = true;
    paragraphs.push({ attrs: paragraphAttrs(undefined), content: [] });
  }
  return {
    doc: schema.node(
      'doc',
      null,
      paragraphs.map(({ attrs, content }) => schema.node('paragraph', attrs, content)),
    ),
    bare,
  };
}

/** What stands between two positions of the editor, as characters of the text. */
export function runsBetween(doc: Node, from: number, to: number): Run[] {
  const runs: Run[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    const formatted = Object.fromEntries(node.marks.map(({ type }) => [type.name, true]));
    if (node.isText) {
      const insert = (node.text ?? '').slice(Math.max(0, from - pos), to - pos);
      if (insert !== '') runs.push({ insert, attributes: formatted });
    } else if (pos < from || pos >= to) {
      return;
    } else if (node.type.name === 'paragraph') {
      runs.push({
        insert: PARAGRAPH_CHARACTER,
        attributes: { [PARAGRAPH]: { ...node.attrs } },
      });
    } else {
      runs.push({
        insert: ATOM_CHARACTER,
        attributes: { ...formatted, [ATOM]: atomValue(node) },
      });
    }
  });
  return runs;
}

/**
 * Whether the text has as many characters as the editor shows. It costs nothing, and tells at once
 * when the two have drifted apart, after which every further change would land in the wrong place.
 */
export const isInStep = (text: LoroText, doc: Node, bare: boolean): boolean =>
  text.length === doc.content.size - doc.childCount - (bare ? 1 : 0);

/** How many characters of the text stand in front of a position, if no paragraph is bare. */
export function offsetAt(doc: Node, position: number, bare = false): number {
  let offset = bare ? -1 : 0;
  let start = 0;
  for (const paragraph of doc.children) {
    if (position <= start) return Math.max(0, offset);
    const inside = position - start - 1;
    if (inside <= paragraph.content.size) return offset + 1 + inside;
    offset += 1 + paragraph.content.size;
    start += paragraph.nodeSize;
  }
  return Math.max(0, offset);
}

/** The position inside a paragraph that has `offset` characters in front of it. */
export function positionAt(doc: Node, offset: number, bare = false): number {
  let first = bare ? 0 : 1;
  let start = 0;
  let last = 1;
  for (const paragraph of doc.children) {
    last = start + 1 + Math.max(0, Math.min(offset - first, paragraph.content.size));
    if (offset <= first + paragraph.content.size) return last;
    first += paragraph.content.size + 1;
    start += paragraph.nodeSize;
  }
  return last;
}

/** What Loro has at a paragraph's or an atom's character, which take one place in the text. */
export const attributesAt = (text: LoroText, offset: number): Attributes =>
  text.sliceDelta(offset, offset + 1)[0]?.attributes ?? {};
