// What a change of the author writes beside the words (M00-11m). Every line says again what stands
// around it, and a file can say a lot of hundreds of lines in a few bytes: to write all of that again
// would make an update of many megabytes out of one key.
import {
  deleteSelection,
  joinBackward,
  joinForward,
  lift,
  setBlockType,
} from '@tiptap/pm/commands';
import type { Node } from '@tiptap/pm/model';
import { deleteColumn } from '@tiptap/pm/tables';
import { describe, expect, it } from 'vitest';
import {
  at,
  both,
  bytesOf,
  devices,
  enter,
  type Line,
  merge,
  node,
  quote,
  raise,
  run,
  type,
  valuesOf,
} from './blocks-testing.ts';
import { onWholeGrid } from './blocks.ts';
import type { Attributes } from './lines.ts';
import { BLOCKS, type Device, outlined } from './testing.ts';

const QUOTE = { type: 'blockquote', id: 'par-0000000q' };
const ITEM = { type: 'bulletList', id: 'par-0000000q' };
const long = 'x'.repeat(50_000);
const many = (count: number, ...place: Attributes[]): Line => [
  count,
  { id: '', future: long, in: place },
];
const cell = (row: string, name: string, more: Attributes = {}): Attributes => ({
  type: 'table',
  id: 'tbl-0000000t',
  row: `par-0000000${row}`,
  cell: `par-0000000${name}`,
  ...more,
});
/** Takes out the paragraph with these words. */
const remove = (device: Device, text: string) => (): void => {
  const from = at(device, text) - 1;
  device.dispatch(device.state.tr.delete(from, from + text.length + 2));
};

describe('a letter', () => {
  const typeIn = (device: Device, text: string) => (): void => {
    type(device, text, 'my ');
  };

  it('M00-11m names no group because one of another type in front of it has the same name', () => {
    const theorem = { type: 'theorem', id: QUOTE.id, kind: 'lemma' };
    const [a, b] = devices('one', ['two', { in: [QUOTE] }], many(100, theorem));
    expect(bytesOf(a, typeIn(a, 'one'))).toBeLessThan(500);
    expect(both(a, b)).toMatch(/^my one \| blockquote\(two\) \| theorem\(, /);
  });

  it('M00-11m fills no gaps of a table where each new cell would say a lot', () => {
    const quotes = Array.from({ length: 23 }, (_, index) => ({
      type: 'blockquote',
      id: `par-000000${String(index + 10)}`,
      later: 'x'.repeat(4800),
    }));
    const [a, b] = devices(
      ['one', { in: [...quotes, cell('r', 'a')] }],
      ['two', { in: [...quotes, cell('r', 'b', { colspan: 39, rowspan: 2 })] }],
      ['three', { in: [...quotes, cell('s', 'c', { colspan: 40 })] }],
    );
    const before = outlined(a.state.doc);
    expect(bytesOf(a, typeIn(a, 'one'))).toBeLessThan(500);
    expect(both(a, b)).toBe(before.replace('one', 'my one'));
  });

  it('M00-11m leaves a cell that reaches out of the table where its lines say a lot', () => {
    const [a, b] = devices(many(100, cell('r', 'a', { rowspan: 5 })), [
      'one',
      { in: [cell('r', 'b')] },
    ]);
    expect(bytesOf(a, typeIn(a, 'one'))).toBeLessThan(500);
    expect(both(a, b)).toContain('tableCell(my one)');
  });
});

describe('a change that would write a lot', () => {
  const dissolve = (device: Device): void => {
    device.run(lift, 2, device.state.doc.firstChild?.content.size);
  };

  it.each<[string, Line, boolean]>([
    ['refused around many lines that say a lot', many(100, QUOTE), false],
    ['done around a few of them', many(10, QUOTE), true],
    ['done around many that say little', [400, { in: [QUOTE] }], true],
  ])('M00-11m is %s, as where a quote is dissolved', (_name, line, isDone) => {
    const [a, b] = devices(line, 'one');
    const before = outlined(a.state.doc);
    dissolve(a);
    expect(both(a, b) !== before).toBe(isDone);
    type(a, 'one', 'my ');
    expect(both(a, b)).toMatch(/my one$/);
  });

  it('M00-11m is refused where the lines would say all of it as headings', () => {
    const [a, b] = devices(many(100), 'one');
    const heading = setBlockType(node('minorHeading'));
    const kindsOf = (): number =>
      valuesOf(b).filter(({ type: kind }) => kind === 'minorHeading').length;
    a.run(heading, 1, a.state.doc.content.size - 1);
    both(a, b);
    expect(kindsOf()).toBe(0);
    // Each would get a name, though it says the same as before.
    const again = (): boolean => a.run(setBlockType(node('paragraph')), 1, 199);
    expect(bytesOf(a, again)).toBeLessThan(100);
    const same = (): void => {
      a.dispatch(a.state.tr.replaceWith(0, 200, a.state.doc.slice(0, 200).content));
    };
    expect(bytesOf(a, same)).toBeLessThan(100);
    // A few at a time can, and still count for what they say afterwards.
    for (let from = 0; from < 100; from += 20) a.run(heading, 2 * from + 1, 2 * (from + 20) - 1);
    both(a, b);
    expect(kindsOf()).toBe(100);
    for (const command of [setBlockType(node('paragraph')), quote]) {
      a.run(command, 1, 199);
      both(a, b);
      expect(kindsOf()).toBe(100);
      expect(a.state.doc.childCount).toBe(101);
    }
  });

  it('M00-11m is refused where groups of one name would stand next to each other', () => {
    for (const place of [[QUOTE], [ITEM], [cell('r', 'a')]])
      for (const [count, isDone] of [
        [100, false],
        [2, true],
      ] as const) {
        const [a, b] = devices(['two', { in: place }], 'one', many(count, ...place));
        remove(a, 'one')();
        expect(both(a, b).includes('one')).toBe(!isDone);
        // They do not become one.
        expect(a.state.doc.childCount).toBe(isDone ? (place[0] === ITEM ? 1 : 2) : 3);
        if (isDone && place[0] === ITEM) expect(a.state.doc.firstChild?.childCount).toBe(2);
      }
  });

  it('M00-11m is refused where a group of the same name comes out of one that is dissolved', () => {
    const [a, b] = devices(
      ['one', { in: [{ ...QUOTE, id: 'par-0000000o' }] }],
      ['two', { in: [{ ...QUOTE, id: 'par-0000000o' }, QUOTE] }],
      many(100, QUOTE),
    );
    const before = outlined(a.state.doc);
    a.run(lift, at(a, 'one'), at(a, 'two'));
    expect(both(a, b)).toBe(before);
  });

  it('M00-11m is done where the groups next to each other have no name, or not the same', () => {
    for (const id of ['', 'par-0000000r']) {
      const [a, b] = devices(
        ['two', { in: [{ ...QUOTE, id }] }],
        'one',
        many(100, id ? QUOTE : { ...QUOTE, id }),
      );
      // With a lot typed in front in the same change, which moves the place.
      const from = at(a, 'one') - 1;
      const { tr } = a.state;
      a.dispatch(tr.delete(from, from + 'one'.length + 2).insertText('my '.repeat(99), 2));
      expect(both(a, b)).not.toContain('one');
    }
  });

  it('M00-11m is refused where the place has moved by what else it does', () => {
    const [a, b] = devices('zero', ['two', { in: [QUOTE] }], 'one', many(100, QUOTE));
    const from = at(a, 'one') - 1;
    const { tr } = a.state;
    a.dispatch(tr.delete(from, from + 'one'.length + 2).insertText('my '.repeat(99), 1));
    expect(both(a, b)).toMatch(/^zero .*\| one \|/);
  });

  it('M00-11m is refused where a lot is pasted into groups that say a lot', () => {
    const quotes = [1, 2, 3, 4, 5].map((index) => ({
      ...QUOTE,
      id: `par-000000q${String(index)}`,
      later: 'x'.repeat(4800),
    }));
    const [a, b] = devices(['one', { in: quotes }], 'two');
    const words = Array.from({ length: 100 }, () => node('paragraph').create());
    for (const text of ['one', 'two']) {
      const before = outlined(a.state.doc);
      a.dispatch(a.state.tr.insert(at(a, text) - 1, words));
      expect(both(a, b) === before).toBe(text === 'one');
    }
  });

  it('M00-11m is refused where an item is split and all that stands in it would get a new name', () => {
    for (const [line, isDone] of [
      [many(100, ITEM), false],
      [many(2, ITEM), true],
    ] as const) {
      const [a, b] = devices(['one', { in: [ITEM] }], line, 'two');
      run(a, enter, 'ne');
      expect(both(a, b).includes('listItem(o), listItem(ne, ')).toBe(isDone);
    }
  });

  it('M00-11m is refused where merged cells leave an empty row that such a cell reaches through', () => {
    for (const [count, isDone] of [
      [100, false],
      [2, true],
    ] as const) {
      const [a, b] = devices(
        many(count, cell('r', 'a', { rowspan: 2 })),
        ['one', { in: [cell('r', 'b')] }],
        ['two', { in: [cell('s', 'c')] }],
      );
      merge(a, 'one', 'two');
      expect(both(a, b).endsWith('tableCell(one, two)))')).toBe(isDone);
      expect(a.state.doc.firstChild?.childCount).toBe(isDone ? 1 : 2);
    }
  });

  it('M00-11m names all that is pasted, whatever the lines around it say', () => {
    const [a, b] = devices(many(100), 'one');
    const words = Array.from({ length: 60 }, () => node('paragraph').create());
    const paste = (): void => {
      a.dispatch(a.state.tr.insert(at(a, 'one') - 1, words));
    };
    expect(bytesOf(a, paste)).toBeLessThan(10_000);
    both(a, b);
    expect(valuesOf(b).filter(({ id }) => id !== '')).toHaveLength(61);
  });

  it('M00-11m is refused where a group gets an attribute that all its lines would say', () => {
    const theorem = { type: 'theorem', id: QUOTE.id, kind: 'lemma' };
    for (const [count, kind] of [
      [100, 'lemma'],
      [2, 'proof'],
    ] as const) {
      const [a, b] = devices(many(count, theorem), 'one');
      a.dispatch(a.state.tr.setNodeAttribute(0, 'kind', 'proof'));
      both(a, b);
      expect(b.state.doc.firstChild?.attrs['kind']).toBe(kind);
    }
  });
});

describe('a long list', () => {
  it('M00-11m is taken apart in one go, and each line written once', () => {
    const items = Array.from({ length: 300 }, (_, index): Line => {
      const id = `par-00000${String(index + 100)}`;
      return [`item${String(index)}`, { id: id.replace('00000', '0000p'), in: [{ ...ITEM, id }] }];
    });
    const [a, b] = devices(...items);
    const size = a.state.doc.content.size;
    expect(
      bytesOf(a, () => {
        a.run(raise, 3, size - 3);
      }),
    ).toBeLessThan(30_000);
    expect(both(a, b)).toBe(items.map(([text]) => text).join(' | '));
  });
});

describe('a column', () => {
  it('M00-11m goes in one go, and what goes with it is not written first', () => {
    const wide = (name: string): Attributes => cell('b', name, { colspan: 29 });
    const row = Array.from({ length: 30 }, (_, index): Line => {
      const name = String(index + 10);
      return [
        name,
        { id: `par-000000${name}`, in: [{ ...cell('a', ''), cell: `par-000001${name}` }] },
      ];
    });
    const lines: Line = [100, { id: '', future: long, in: [wide('x')] }];
    const [a, b] = devices(
      ...row,
      lines,
      ['big', { in: [wide('x')] }],
      ['end', { in: [cell('b', 'y')] }],
    );
    const drop = onWholeGrid(deleteColumn);
    expect(
      bytesOf(a, () => {
        a.run(drop, at(a, 'big'));
      }),
    ).toBeLessThan(2000);
    both(a, b);
    expect(b.state.doc.textContent).toBe('39end');
  });
});

describe('a selection', () => {
  const inR = { ...QUOTE, id: 'par-0000000r' };
  const cases: [Line, boolean][] = [
    [many(100, QUOTE), false],
    [many(2, QUOTE), true],
  ];

  it('M00-11m is not deleted where that brings a quote next to another of its name', () => {
    for (const [line, isDone] of cases) {
      const [a, b] = devices(['two', { in: [QUOTE] }], ['one', { in: [inR] }], line);
      const before = outlined(a.state.doc);
      a.run(deleteSelection, at(a, 'two') + 1, at(a, 'one') + 1);
      expect(both(a, b)).toBe(isDone ? 'blockquote(tne) | blockquote(, )' : before);
    }
  });

  it('M00-11m and a key at the border do not join two quotes where all lines of one say a lot', () => {
    const edges = [
      [joinBackward, 'one', 0, 0],
      [joinForward, 'two', 3, 3],
      [deleteSelection, 'two', 3, 7],
    ] as const;
    for (const [line, isDone] of [
      [many(100, inR), false],
      [many(2, inR), true],
    ] as const)
      for (const [command, text, from, to] of edges) {
        const [a, b] = devices(['two', { in: [QUOTE] }], ['one', { in: [inR] }], line);
        const before = outlined(a.state.doc);
        a.run(command, at(a, text) + from, at(a, text) + to);
        expect(both(a, b) !== before).toBe(isDone);
      }
  });

  it('M00-11m is not deleted where that opens such a quote', () => {
    for (const [line, isDone] of cases) {
      const [a, b] = devices(['two', { in: [QUOTE] }], 'one', ['more', { in: [QUOTE] }], line);
      const before = outlined(a.state.doc);
      a.dispatch(a.state.tr.delete(at(a, 'one') - 1, at(a, 'more') + 2));
      expect(both(a, b)).toBe(isDone ? 'blockquote(two) | blockquote(re, , )' : before);
    }
  });

  it('M00-11m of a few lines that say far too much is not put in a quote, but one can be split', () => {
    const value = { future: 'x'.repeat(1_500_000) };
    const [a, b] = devices(['one', value], ['two', value], ['three', value]);
    const before = outlined(a.state.doc);
    a.run(quote, 1, a.state.doc.content.size - 1);
    expect(both(a, b)).toBe(before);
    run(a, enter, 'ne');
    expect(both(a, b)).toBe('o | ne | two | three');
  });
});

describe('a table', () => {
  const par = (text: string): Node => node('paragraph').create(null, BLOCKS.schema.text(text));
  const cellOf = (spans: Attributes, ...inside: Node[]): Node =>
    node('tableCell').create(spans, inside);
  const tableOf = (...rows: Node[][]): Node =>
    node('table').create(
      null,
      rows.map((cells) => node('tableRow').create(null, cells)),
    );

  it('M00-11m without a cell goes, also where the gaps of the one around it are not filled', () => {
    const [a, b] = devices('one');
    const wide = tableOf(
      [cellOf({}, tableOf([])), cellOf({ colspan: 39, rowspan: 2 }, par('two'))],
      [cellOf({ colspan: 40 }, par('three'))],
    );
    let inside = wide;
    for (let depth = 0; depth < 3; depth += 1)
      inside = node('theorem').create({ kind: 'k'.repeat(4800) }, inside);
    a.dispatch(a.state.tr.insert(a.state.doc.content.size, inside));
    expect(both(a, b)).toBe(
      'one | theorem(theorem(theorem(table(tableRow(tableCell(), tableCell(two)), tableRow(tableCell(three))))))',
    );
  });

  it('M00-11m without a cell lets the lists around it become one, if that is no lot to write', () => {
    for (const [count, isDone] of [
      [100, false],
      [2, true],
    ] as const) {
      const [a, b] = devices(['two', { in: [ITEM] }], 'one', many(count, ITEM));
      const before = outlined(a.state.doc);
      const from = at(a, 'one') - 1;
      a.dispatch(a.state.tr.replaceWith(from, from + 'one'.length + 2, tableOf([])));
      expect(both(a, b)).toBe(isDone ? 'bulletList(listItem(two), listItem(, ))' : before);
    }
  });

  it('M00-11m in a cell of another loses its empty rows, and so does the one around it', () => {
    const [a, b] = devices('one');
    const inner = tableOf([cellOf({ rowspan: 2 }, par('a'))], []);
    const outer = tableOf(
      [cellOf({ rowspan: 2 }, inner), cellOf({ rowspan: 2 }, par('b'))],
      [],
      [cellOf({}, par('c')), cellOf({}, par('d'))],
    );
    a.dispatch(a.state.tr.insert(a.state.doc.content.size, outer));
    expect(both(a, b)).toBe(
      'one | table(tableRow(tableCell(table(tableRow(tableCell(a)))), tableCell(b)), tableRow(tableCell(c), tableCell(d)))',
    );
    a.state.doc.descendants(({ attrs }) => {
      expect(attrs['rowspan'] ?? 1).toBe(1);
    });
  });
});

describe('a cell', () => {
  it('M00-11m gets another name where a heading next to it has the same', () => {
    const [a, b] = devices(
      ['one', { in: [cell('r', 'a', { header: true })] }],
      ['two', { in: [cell('r', 'b')] }],
      // Says too much to get a name where none is needed.
      ['three', { future: long, in: [cell('r', 'a')] }],
    );
    const from = at(a, 'two') - 2;
    a.dispatch(a.state.tr.delete(from, from + 'two'.length + 4));
    expect(both(a, b)).toBe('table(tableRow(tableHeader(one), tableCell(three)))');
  });
});
