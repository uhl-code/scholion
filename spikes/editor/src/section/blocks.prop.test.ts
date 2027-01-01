// M00-11m as a property: whatever two devices do at the same time to lists, quotes, theorems, code,
// figures and tables, with the commands an author has, both end with the same section, the schema
// allows it, the editors show what Loro holds, and no letter disappears that nobody deleted.
import * as fc from 'fast-check';
import {
  chainCommands,
  deleteSelection,
  joinBackward,
  joinForward,
  lift,
  selectNodeBackward,
  setBlockType,
  splitBlock,
  wrapIn,
} from '@tiptap/pm/commands';
import { Fragment, type NodeType, Slice } from '@tiptap/pm/model';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from '@tiptap/pm/schema-list';
import { type Command, EditorState, TextSelection } from '@tiptap/pm/state';
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  deleteColumn,
  deleteRow,
  mergeCells,
  CellSelection,
  splitCell,
  toggleHeaderRow,
} from '@tiptap/pm/tables';
import { LoroDoc, UndoManager } from 'loro-crdt';
import { describe, expect, it } from 'vitest';
import { sync } from '../testing/bound-device.ts';
import { onWholeGrid } from './blocks.ts';
import {
  BLOCKS,
  caretAt,
  check,
  Deleted,
  Device,
  expectLetters,
  Letters,
  lettersOf,
  ORIGIN,
  said,
} from './testing.ts';

const RUNS = Math.max(1000, fc.readConfigureGlobal().numRuns ?? 0);
const TIMEOUT_MS = RUNS * 90;

const { schema } = BLOCKS;
const node = (name: string): NodeType => {
  const type = schema.nodes[name];
  if (type === undefined) throw new Error(`no ${name}`);
  return type;
};
const item = node('listItem');

/** Commands that may delete nothing. */
/** Says of the theorem around the caret that it is something else, and nothing to its lines. */
const rename: Command = (state, dispatch) => {
  const { $from } = state.selection;
  const depth = Array.from({ length: $from.depth }, (_, index) => $from.depth - index).find(
    (one) => $from.node(one).type === node('theorem'),
  );
  if (depth === undefined) return false;
  const kind = $from.node(depth).attrs['kind'] === 'proof' ? 'lemma' : 'proof';
  dispatch?.(state.tr.setNodeAttribute($from.before(depth), 'kind', kind));
  return true;
};

const SHAPES = {
  rename,
  enter: chainCommands(splitListItem(item), splitBlock),
  bullets: wrapInList(node('bulletList')),
  numbers: wrapInList(node('orderedList')),
  sink: sinkListItem(item),
  raise: liftListItem(item),
  lift,
  quote: wrapIn(node('blockquote')),
  theorem: wrapIn(node('theorem'), { kind: 'lemma' }),
  heading: setBlockType(node('minorHeading')),
  code: setBlockType(node('codeBlock'), { language: 'ts' }),
  math: setBlockType(node('displayMath')),
  figure: setBlockType(node('figure'), { image: 'sha', alt: 'A tree' }),
  plain: setBlockType(node('paragraph')),
  rowBefore: onWholeGrid(addRowBefore),
  rowAfter: onWholeGrid(addRowAfter),
  columnBefore: onWholeGrid(addColumnBefore),
  columnAfter: onWholeGrid(addColumnAfter),
  header: onWholeGrid(toggleHeaderRow),
  split: onWholeGrid(splitCell),
} satisfies Record<string, Command>;

/** Commands that delete what stands in them, or, at the edge of a block, join it with the next. */
const DELETES = {
  back: chainCommands(deleteSelection, joinBackward, selectNodeBackward),
  forward: chainCommands(deleteSelection, joinForward),
  row: onWholeGrid(deleteRow),
  column: onWholeGrid(deleteColumn),
} satisfies Record<string, Command>;

const at = fc.nat({ max: 9999 });
const shapes = Object.keys(SHAPES) as (keyof typeof SHAPES)[];
const deletes = Object.keys(DELETES) as (keyof typeof DELETES)[];
const edit = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({
      kind: fc.constant('type' as const),
      at,
      length: fc.integer({ min: 1, max: 3 }),
    }),
  },
  {
    weight: 10,
    arbitrary: fc.record({ kind: fc.constantFrom(...shapes), at, to: fc.option(at) }),
  },
  {
    weight: 4,
    arbitrary: fc.record({ kind: fc.constantFrom(...deletes), at, to: fc.option(at) }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('cite' as const), at }) },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant('table' as const),
      at,
      rows: fc.integer({ min: 1, max: 3 }),
      columns: fc.integer({ min: 1, max: 3 }),
    }),
  },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('merge' as const), at, to: at }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('move' as const), at, to: at, goal: at }) },
);
type Edit = typeof edit extends fc.Arbitrary<infer T> ? T : never;
const who = fc.nat({ max: 1 });
const step = fc.oneof(
  { weight: 6, arbitrary: fc.record({ who, edit }) },
  { weight: 1, arbitrary: fc.constant('sync' as const) },
);
const undoStep = fc.oneof(
  { weight: 6, arbitrary: fc.record({ who, edit }) },
  { weight: 2, arbitrary: fc.record({ who, undo: fc.boolean() }) },
  { weight: 1, arbitrary: fc.constant('sync' as const) },
);
const before = fc.array(edit, { maxLength: 6, size: 'max' });
const steps = { minLength: 1, maxLength: 16, size: 'max' as const };

/** Merges the cells around both ends of the selection, if one table has them. */
const merge: Command = ({ doc, selection }, dispatch) => {
  const cellAt = (position: number): number | undefined => {
    const $position = doc.resolve(position);
    for (let depth = $position.depth; depth > 0; depth -= 1)
      if (['tableCell', 'tableHeader'].includes($position.node(depth).type.name))
        return $position.before(depth);
    return undefined;
  };
  const [anchor, head] = [cellAt(selection.from), cellAt(selection.to)];
  if (anchor === undefined || head === undefined) return false;
  const [$anchor, $head] = [doc.resolve(anchor), doc.resolve(head)];
  if ($anchor.node(-1) !== $head.node(-1)) return false;
  const cells = new CellSelection($anchor, $head);
  return mergeCells(EditorState.create({ doc, selection: cells }), dispatch);
};

function edited(device: Device, one: Edit, letters: Letters): void {
  const { state } = device;
  const from = caretAt(state, one.at);
  // Enter with a selection deletes it.
  const isRange = 'to' in one && one.to !== null && one.kind !== 'enter';
  const to = isRange ? caretAt(state, one.to ?? 0) : from;
  const old = lettersOf(state.doc);
  switch (one.kind) {
    case 'type':
      device.dispatch(state.tr.insertText(letters.take(one.length), from));
      break;
    case 'cite':
      device.dispatch(
        state.tr.insert(from, schema.node('citation', { refs: [{ sourceId: letters.take(1) }] })),
      );
      break;
    case 'table': {
      const paragraph = () => schema.node('paragraph', null, schema.text(letters.take(1)));
      const rows = Array.from({ length: one.rows }, () =>
        schema.node(
          'tableRow',
          null,
          Array.from({ length: one.columns }, () => schema.node('tableCell', null, paragraph())),
        ),
      );
      const $from = state.doc.resolve(from);
      device.dispatch(state.tr.insert($from.after(), schema.node('table', null, rows)));
      break;
    }
    case 'merge':
      device.run(onWholeGrid(merge), from, to);
      break;
    case 'move': {
      // Cut and paste, with the IDs the blocks had, as a drag inside the editor does it.
      const { $from, $to } = TextSelection.between(state.doc.resolve(from), state.doc.resolve(to));
      const range = $from.blockRange($to);
      if (!range) return;
      const slice = new Slice(Fragment.from(state.doc.slice(range.start, range.end).content), 0, 0);
      const tr = state.tr.delete(range.start, range.end);
      const goal = TextSelection.near(tr.doc.resolve(one.goal % (tr.doc.content.size + 1)));
      const { $from: $goal } = goal;
      tr.replaceRange(
        $goal.depth > 0 ? $goal.after() : 0,
        $goal.depth > 0 ? $goal.after() : 0,
        slice,
      );
      device.dispatch(tr);
      break;
    }
    default: {
      const command: Command = { ...SHAPES, ...DELETES }[one.kind];
      if (!device.run(command, from, to)) return;
    }
  }
  const left = lettersOf(device.state.doc);
  const gone = Array.from(old).filter((letter) => !left.includes(letter));
  if (Object.hasOwn(DELETES, one.kind)) letters.deleted.record(old, left);
  else expect(gone, `deleted by ${JSON.stringify(one)}`).toEqual([]);
}

/** Two devices with one section, which one author has worked on before. */
function start(
  isUndone: boolean,
  script: readonly Edit[],
): { devices: [Device, Device]; letters: [Letters, Letters] } {
  let seed = 0;
  const random = (bytes: Uint8Array<ArrayBuffer>): Uint8Array =>
    bytes.map(() => (seed = (seed * 75 + 74) % 65537) % 256);
  const origin = new LoroDoc();
  origin.setPeerId(3n);
  const writer = new Device(origin, random, BLOCKS);
  writer.dispatch(writer.state.tr.insertText(ORIGIN.join(''), 1));
  writer.dispatch(writer.state.tr.split(4));
  const deleted = new Deleted();
  const own = new Letters(0x3400, deleted);
  for (const one of script) {
    edited(writer, one, own);
    check(writer, `before both begin, after ${JSON.stringify(one)}`);
  }
  const snapshot = origin.export({ mode: 'snapshot' });
  const device = (peer: bigint): Device => {
    const doc = new LoroDoc();
    doc.setPeerId(peer);
    doc.import(snapshot);
    return new Device(doc, random, BLOCKS);
  };
  const letters = [
    new Letters(0x4e00, deleted),
    new Letters(isUndone ? 0x6e00 : 0x20000, deleted),
  ] as const;
  // What stood there before belongs to neither.
  letters[0].typed.push(...own.typed);
  return { devices: [device(1n), device(2n)], letters: [...letters] };
}

/** Both move the same paragraph, which then stands there twice, and each deletes from another copy. */
const COPIES: [Edit[], ({ who: number; edit: Edit } | 'sync')[]] = [
  [],
  [
    { who: 1, edit: { kind: 'move', at: 0, to: 0, goal: 0 } },
    { who: 0, edit: { kind: 'move', at: 0, to: 0, goal: 0 } },
    'sync',
    { who: 1, edit: { kind: 'back', at: 167, to: 0 } },
    { who: 0, edit: { kind: 'back', at: 3564, to: 4935 } },
  ],
];

describe('the blocks of a section', () => {
  it(
    'M00-11m two devices change lists, quotes and tables at the same time: the same section on both, and no letter is lost',
    async () => {
      await fc.assert(
        fc.property(before, fc.array(step, steps), (setup, script) => {
          const { devices, letters } = start(false, setup);
          for (const one of script) {
            if (one === 'sync') {
              sync(...devices);
              for (const device of devices) check(device, 'after a sync');
              continue;
            }
            const device = devices[one.who === 0 ? 0 : 1];
            edited(device, one.edit, letters[one.who === 0 ? 0 : 1]);
            check(device, `after ${JSON.stringify(one)}`);
          }
          sync(...devices);
          const [a, b] = devices;
          for (const device of devices) check(device, 'at the end');
          expect(said(a.state.doc)).toEqual(said(b.state.doc));
          expectLetters(a.state.doc, letters);
          for (const { doc } of devices) doc.free();
        }),
        { numRuns: RUNS, examples: [COPIES] },
      );
    },
    TIMEOUT_MS,
  );

  it(
    'M00-11m undo and redo on both devices: the same section on both, and no letter is lost but the author’s own by undo',
    async () => {
      await fc.assert(
        fc.property(before, fc.array(undoStep, steps), (setup, script) => {
          const { devices, letters } = start(true, setup);
          const managers = devices.map(
            ({ doc }) =>
              new UndoManager(doc, { mergeInterval: 0, excludeOriginPrefixes: ['sys:'] }),
          );
          const old = [...(letters[0].typed as readonly string[])];
          for (const one of script) {
            if (one === 'sync') {
              sync(...devices);
              for (const device of devices) check(device, 'after a sync');
              continue;
            }
            const device = devices[one.who === 0 ? 0 : 1];
            if ('undo' in one) {
              // It may take back what this device typed; the other's letters have to stay.
              letters[one.who === 0 ? 0 : 1].typed = one.who === 0 ? [...old] : [];
              if (one.undo) managers[one.who]?.undo();
              else managers[one.who]?.redo();
            } else edited(device, one.edit, letters[one.who === 0 ? 0 : 1]);
            check(device, `after ${JSON.stringify(one)}`);
          }
          sync(...devices);
          for (const device of devices) check(device, 'at the end');
          expectLetters(devices[0].state.doc, letters);
          expect(said(devices[0].state.doc)).toEqual(said(devices[1].state.doc));
        }),
        { numRuns: RUNS },
      );
    },
    TIMEOUT_MS,
  );
});
