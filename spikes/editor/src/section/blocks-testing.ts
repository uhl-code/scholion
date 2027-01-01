// What the tests of the blocks share (M00-11m): two devices with one section, and what one author does.
import { chainCommands, splitBlock, wrapIn } from '@tiptap/pm/commands';
import type { Node } from '@tiptap/pm/model';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from '@tiptap/pm/schema-list';
import { type Command, EditorState } from '@tiptap/pm/state';
import { CellSelection, mergeCells } from '@tiptap/pm/tables';
import { LoroDoc } from 'loro-crdt';
import { expect } from 'vitest';
import { sync } from '../testing/bound-device.ts';
import type { Attributes } from './lines.ts';
import { BLOCKS, Device, outlined, said, SECTION } from './testing.ts';
import { configureText } from './text.ts';

const { nodes } = BLOCKS.schema;
export const node = (name: string) => {
  const type = nodes[name];
  if (type === undefined) throw new Error(`no ${name}`);
  return type;
};
export const bullets = wrapInList(node('bulletList'));
export const numbers = wrapInList(node('orderedList'));
export const sink = sinkListItem(node('listItem'));
export const raise = liftListItem(node('listItem'));
export const enter: Command = chainCommands(splitListItem(node('listItem')), splitBlock);
export const quote = wrapIn(node('blockquote'));
export const theorem = wrapIn(node('theorem'), { kind: 'lemma' });

let seed = 0;
const random = (bytes: Uint8Array<ArrayBuffer>): Uint8Array =>
  bytes.map(() => (seed = (seed * 75 + 74) % 65537) % 256);

export function open(origin: LoroDoc, peer: bigint): Device {
  const doc = new LoroDoc();
  doc.setPeerId(peer);
  doc.import(origin.export({ mode: 'snapshot' }));
  return new Device(doc, random, BLOCKS);
}

/** A number stands for that many empty lines; one mark speaks of them all, which takes a few bytes. */
export type Line = readonly [text: string | number, value?: Attributes];
/** Two devices with the same section, one paragraph per text, or one line per value. */
export function devices(...lines: (string | Line)[]): [Device, Device] {
  const origin = new LoroDoc();
  origin.setPeerId(9n);
  configureText(origin);
  origin.getText(SECTION).applyDelta(
    lines.flatMap((line, index) => {
      const [text, value = {}] = typeof line === 'string' ? [line] : line;
      const id = `par-0000000${String(index + 1)}`;
      return [
        {
          insert: '\n'.repeat(typeof text === 'number' ? text : 1),
          attributes: { [`p:${String(index)}`]: { id, ...value } },
        },
        ...(typeof text === 'number' || text === '' ? [] : [{ insert: text }]),
      ];
    }),
  );
  origin.commit();
  return [open(origin, 1n), open(origin, 2n)];
}

/** A section of empty lines that one mark speaks of, which takes a few bytes in Loro. */
export function marked(count: number, value: Attributes): Device {
  const origin = new LoroDoc();
  configureText(origin);
  const text = origin.getText(SECTION);
  text.insert(0, '\n'.repeat(count));
  text.mark({ start: 0, end: count }, 'p:1', value);
  origin.commit();
  return open(origin, 1n);
}

/** The bytes another device would get for what `change` does. */
export function bytesOf(device: Device, change: () => void): number {
  const from = device.doc.oplogVersion();
  change();
  return device.doc.export({ mode: 'update', from }).length;
}

/** The position in front of the first occurrence of `text`. */
export function at({ state }: Device, text: string): number {
  let found = -1;
  state.doc.descendants((child, pos) => {
    const index = child.text?.indexOf(text) ?? -1;
    if (found < 0 && index >= 0) found = pos + index;
  });
  if (found < 0) throw new Error(`no "${text}" in ${outlined(state.doc)}`);
  return found;
}

export const run = (device: Device, command: Command, from: string, to = from): void => {
  expect(device.run(command, at(device, from), at(device, to))).toBe(true);
};
export const type = (device: Device, before: string, text: string): void => {
  device.dispatch(device.state.tr.insertText(text, at(device, before)));
};

export function check(device: Device): void {
  device.state.doc.check();
  expect(said(device.state.doc)).toEqual(said(device.stored()));
}
/** The section, once both devices have it: on screen and in Loro. */
export function both(a: Device, b: Device): string {
  [a, b].forEach(check);
  sync(a, b);
  [a, b].forEach(check);
  expect(said(a.state.doc)).toEqual(said(b.state.doc));
  return outlined(a.state.doc);
}

/** What Loro has of every line. */
export const valuesOf = ({ text }: Device): Attributes[] =>
  text.toDelta().flatMap(({ insert = '', attributes = {} }) =>
    // Empty lines of which one mark speaks come as one piece.
    /^\n+$/.test(insert)
      ? Array.from(insert).flatMap(() => Object.values(attributes) as Attributes[])
      : [],
  );
export const placesOf = (device: Device): unknown[] => valuesOf(device).map((value) => value['in']);

export const table = (...rows: string[][]): Node =>
  node('table').create(
    null,
    rows.map((row) =>
      node('tableRow').create(
        null,
        row.map((text) =>
          node('tableCell').create(
            null,
            node('paragraph').create(null, text === '' ? [] : BLOCKS.schema.text(text)),
          ),
        ),
      ),
    ),
  );

/** Merges the cells that hold `from` and `to`. */
export function merge(device: Device, from: string, to: string): void {
  const { doc } = device.state;
  const selection = CellSelection.create(doc, at(device, from) - 2, at(device, to) - 2);
  mergeCells(EditorState.create({ doc, selection }), (tr) => {
    const made = device.state.tr;
    for (const change of tr.steps) made.step(change);
    device.dispatch(made);
  });
}
