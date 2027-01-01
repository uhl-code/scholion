// Whatever the lines of a section say (M00-11m): files and other devices can hold anything. The
// editor shows something the schema allows, and after every change what Loro holds.
import {
  chainCommands,
  joinBackward,
  lift,
  setBlockType,
  splitBlock,
  wrapIn,
} from '@tiptap/pm/commands';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from '@tiptap/pm/schema-list';
import { type Command, TextSelection } from '@tiptap/pm/state';
import {
  addColumnAfter,
  addRowAfter,
  deleteColumn,
  deleteRow,
  splitCell,
  toggleHeaderRow,
} from '@tiptap/pm/tables';
import * as fc from 'fast-check';
import type { Value } from 'loro-crdt';
import { expect, it } from 'vitest';
import { sync } from '../testing/bound-device.ts';
import { onWholeGrid } from './blocks.ts';
import { check, devices, node } from './blocks-testing.ts';
import type { Attributes } from './lines.ts';
import { type Device, said } from './testing.ts';
import { PARAGRAPH, readAttributes } from './text.ts';

const RUNS = Math.max(1000, fc.readConfigureGlobal().numRuns ?? 0);
const TIMEOUT_MS = RUNS * 90;

const item = node('listItem');
const COMMANDS: readonly Command[] = [
  chainCommands(splitListItem(item), splitBlock),
  joinBackward,
  lift,
  wrapIn(node('blockquote')),
  wrapInList(node('bulletList')),
  sinkListItem(item),
  liftListItem(item),
  setBlockType(node('codeBlock')),
  ...[addRowAfter, addColumnAfter, deleteRow, deleteColumn, toggleHeaderRow, splitCell].map(
    onWholeGrid,
  ),
];

/** Loro makes a field of this name the prototype, so that it can be read but is not there. */
const HIDDEN = JSON.parse('{"__proto__":{"type":"blockquote","id":"par-00000003"}}') as Value;

/** Too much to be written again for a name alone, and too much to be shown (lines.ts). */
const LONG = 'x'.repeat(2500);
const TOO_LONG = 'x'.repeat(6000);

const name = fc.constantFrom<Value[]>(
  'par-00000001',
  'par-00000002',
  'tbl-00000001',
  'thm-00000001',
  'x',
  '',
  '__proto__',
  5,
  null,
  { a: 1 },
);
const kind = fc.constantFrom<Value[]>(
  'blockquote',
  'theorem',
  'bulletList',
  'orderedList',
  'table',
  'aside',
  'figure',
  'codeBlock',
  'paragraph',
  'listItem',
  'tableRow',
  'doc',
  'text',
  'unknownGroup',
  '__proto__',
  7,
);
const span = fc.constantFrom<Value[]>(1, 2, 3, 0, -1, 1e9, 1.5, 'x');
const entry = fc.oneof(
  { weight: 1, arbitrary: fc.constantFrom<Value[]>(null, 'a', [1], {}, HIDDEN) },
  {
    weight: 9,
    arbitrary: fc.record(
      {
        type: kind,
        id: name,
        row: name,
        cell: name,
        colspan: span,
        rowspan: span,
        header: fc.constantFrom<Value[]>(true, false, 'y'),
        kind: fc.constantFrom<Value[]>('lemma', 'proof', 3, { en: 'Lemma' }),
        later: fc.constantFrom<Value[]>(1, 2, 3, LONG, TOO_LONG),
      },
      { requiredKeys: [] },
    ),
  },
);
/** A group that may have no name yet, so that a letter in it gives it one. */
const group = fc.record<Attributes>({
  type: fc.constantFrom('blockquote', 'bulletList', 'theorem'),
  id: fc.constantFrom('', 'par-00000001'),
});
const line = fc.record(
  {
    id: name,
    type: kind,
    alt: name,
    in: fc.oneof(
      { weight: 8, arbitrary: fc.array(entry, { maxLength: 3 }) },
      { weight: 1, arbitrary: fc.tuple(group, fc.constant({ later: TOO_LONG }), group) },
      { weight: 1, arbitrary: fc.constantFrom<Value[]>('a', { a: 1 }, null) },
    ),
  },
  { requiredKeys: [] },
);
/** How many lines say the entry that is too long to be shown; each device has its own mark. */
const hidden = ({ text }: Device): number =>
  text
    .toDelta()
    .filter(({ attributes = {} }) =>
      JSON.stringify(readAttributes(attributes)[PARAGRAPH] ?? null).includes(TOO_LONG),
    )
    .reduce((lines, { insert = '' }) => lines + insert.split('\n').length - 1, 0);

const at = fc.nat({ max: 999 });
const step = fc.record({
  who: fc.constantFrom(0, 1),
  command: fc.option(fc.nat({ max: COMMANDS.length - 1 })),
  at,
  to: at,
  isSynced: fc.boolean(),
});

it(
  'M00-11m whatever a file says of its lines, the editor shows what Loro holds',
  async () => {
    await fc.assert(
      fc.property(
        fc.array(line, { minLength: 1, maxLength: 6 }),
        fc.array(step, { maxLength: 6 }),
        (lines, steps) => {
          const both = devices(
            ...lines.map((value, index) => [String(index), value as Attributes] as const),
          );
          both.forEach(check);
          for (const { who, command, at: from, to, isSynced } of steps) {
            const device = both[who === 0 ? 0 : 1];
            const { doc } = device.state;
            const place = (seed: number): number =>
              TextSelection.near(doc.resolve(seed % (doc.content.size + 1))).from;
            const words = doc.textContent.length;
            const made = COMMANDS[command ?? -1];
            if (made === undefined) {
              const held = hidden(device);
              device.dispatch(device.state.tr.insertText('z', place(from)));
              expect(device.state.doc.textContent).toHaveLength(words + 1);
              expect(hidden(device)).toBe(held);
            } else device.run(made, place(from), place(to));
            if (isSynced) sync(...both);
            both.forEach(check);
          }
          sync(...both);
          both.forEach(check);
          expect(said(both[0].state.doc)).toEqual(said(both[1].state.doc));
        },
      ),
      { numRuns: RUNS },
    );
  },
  TIMEOUT_MS,
);
