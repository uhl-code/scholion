// Devices for the tests of the section text (M00-11k).
import type { Node, Schema } from '@tiptap/pm/model';
import { type Command, EditorState, type Plugin, TextSelection } from '@tiptap/pm/state';
import type { LoroDoc, LoroText } from 'loro-crdt/web';
import { expect } from 'vitest';
import type { RandomBytes } from '../ids.ts';
import { bindingPlugin } from '../loro-binding.ts';
import type { CitationRef } from '../prose/schema.ts';
import { BoundDevice } from '../testing/bound-device.ts';
import { sectionOf } from './binding.ts';
import { blockPlugins, blockSchema } from './blocks.ts';
import { paragraphIds } from './ids.ts';
import { sectionSchema } from './schema.ts';
import { configureText, readSection } from './text.ts';

export const SECTION = 'prose:sec-0000000a';
export const schema: Schema = sectionSchema();

/** The section as one line: `|` before a paragraph with a line feed in Loro, atoms as `[name]`. */
export const shown = (doc: Node): string =>
  doc.children
    .map((paragraph) =>
      paragraph.children.map((node) => node.text ?? `[${node.type.name}]`).join(''),
    )
    .join('|');

/** All that a section shows, without what its lines were when they were read (`weight`). */
export const said = (doc: Node): unknown =>
  JSON.parse(JSON.stringify(doc, (key, value: unknown) => (key === 'weight' ? undefined : value)));

/** A block as one line of text: `bulletList(listItem(one), listItem(two))`. */
export function outlined(node: Node): string {
  if (node.isTextblock) {
    const words = shown(node.type.schema.node('doc', null, node));
    return node.type.name === 'paragraph' ? words : `${node.type.name}:${words}`;
  }
  const inside = node.children.map(outlined).join(node.type.name === 'doc' ? ' | ' : ', ');
  return node.type.name === 'doc' ? inside : `${node.type.name}(${inside})`;
}

interface Kind {
  readonly schema: Schema;
  readonly plugins: (random: RandomBytes) => readonly Plugin[];
}

export class Device extends BoundDevice<{ readonly bare: boolean }> {
  readonly text: LoroText;
  readonly schema: Schema;

  constructor(
    doc: LoroDoc,
    random: RandomBytes,
    { schema: kind, plugins }: Kind = { schema, plugins: (bytes) => [paragraphIds(bytes)] },
  ) {
    configureText(doc);
    const text = doc.getText(SECTION);
    const binding = sectionOf({ doc, text });
    super(
      doc,
      binding,
      EditorState.create({
        doc: readSection(kind, text.toDelta()).doc,
        plugins: [bindingPlugin(binding), ...plugins(random)],
      }),
    );
    this.text = text;
    this.schema = kind;
  }

  /** The section as Loro has it, read anew. */
  stored(): Node {
    return readSection(this.schema, this.text.toDelta()).doc;
  }

  /** Runs a command with the caret, or a selection, at the given places. */
  run(command: Command, anchor: number, head = anchor): boolean {
    const { doc, tr } = this.state;
    this.apply(tr.setSelection(TextSelection.between(doc.resolve(anchor), doc.resolve(head))));
    return command(this.state, (made) => {
      this.dispatch(made);
    });
  }
}

/** With all blocks of editor.md (blocks.ts) instead of paragraphs only. */
export const BLOCKS: Kind = { schema: blockSchema(), plugins: blockPlugins };

/**
 * The letters that somebody deleted. What both devices moved stands there twice (ADR-0004, limit 1 of
 * M00-11k), and each can delete another copy: a letter is gone once as many copies were deleted as
 * there were.
 */
export class Deleted extends Set<string> {
  readonly #copies = new Map<string, number>();
  /** What a command of one device took out of the section. */
  record(before: string, after: string): void {
    const count = (text: string, letter: string): number => text.split(letter).length - 1;
    for (const letter of new Set(before)) {
      const [were, left] = [count(before, letter), count(after, letter)];
      const copies = (this.#copies.get(letter) ?? 0) + Math.max(0, were - left);
      this.#copies.set(letter, copies);
      if (left === 0 || copies >= were) this.add(letter);
    }
  }
}

/**
 * Letters nobody types twice, so that each can be followed: one from each device's own range. Those
 * from 0x20000 on take two places in the text.
 */
export class Letters {
  #next: number;
  readonly deleted: Deleted;
  typed: string[] = [];
  constructor(first: number, deleted: Deleted) {
    this.#next = first;
    this.deleted = deleted;
  }
  take(length: number): string {
    let letters = '';
    for (let index = 0; index < length; index += 1) {
      const letter = String.fromCodePoint(this.#next);
      this.#next += 1;
      this.typed.push(letter);
      letters += letter;
    }
    return letters;
  }
}

/** Every letter between two positions; a citation has one in its source. */
export const lettersOf = (doc: Node, from = 0, to = doc.content.size): string =>
  doc.textBetween(from, to, '', ({ attrs }) =>
    typeof attrs['tex'] === 'string'
      ? attrs['tex']
      : ((attrs['refs'] as CitationRef[])[0]?.sourceId ?? ''),
  );

/** A place for the caret, which no browser puts inside a character. */
export function caretAt({ doc }: EditorState, seed: number): number {
  const { from } = TextSelection.near(doc.resolve(seed % (doc.content.size + 1)));
  const isInside = /^[\uDC00-\uDFFF]/.test(
    doc.textBetween(from, Math.min(from + 1, doc.content.size)),
  );
  return isInside ? from - 1 : from;
}

/** Every letter of `letters` that nobody deleted stands in the section. */
export function expectLetters(doc: Node, letters: readonly Letters[]): void {
  const left = lettersOf(doc);
  for (const { typed, deleted } of letters)
    for (const letter of [...ORIGIN, ...typed])
      if (!deleted.has(letter)) expect(left.includes(letter), `${letter} of ${left}`).toBe(true);
}

/** What stands in the section before either device writes. */
export const ORIGIN = ['a', 'b', 'c', 'd', 'e', 'f'];

export function check(device: Device, note: string): void {
  device.state.doc.check();
  expect(said(device.state.doc), note).toEqual(said(device.stored()));
}
