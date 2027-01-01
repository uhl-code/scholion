// What a change of the author writes beside the words (M00-11m). Every line says again what stands
// around it, and a file can say a lot of hundreds of lines in a few bytes: to write all of that again
// would make an update of many megabytes out of one key.
import { lift } from '@tiptap/pm/commands';
import { describe, expect, it } from 'vitest';
import {
  at,
  both,
  bytesOf,
  devices,
  type Line,
  merge,
  node,
  type,
  valuesOf,
} from './blocks-testing.ts';
import type { Attributes } from './lines.ts';
import { type Device, outlined } from './testing.ts';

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

  it('M00-11m is refused, as where a quote is dissolved around lines that say a lot', () => {
    const cases: [Line, boolean][] = [
      [many(100, QUOTE), false],
      // A few are always written, and many that say little.
      [many(10, QUOTE), true],
      [[3000, { in: [QUOTE] }], true],
    ];
    for (const [line, isDone] of cases) {
      const [a, b] = devices(line, 'one');
      const before = outlined(a.state.doc);
      dissolve(a);
      expect(both(a, b) !== before).toBe(isDone);
      type(a, 'one', 'my ');
      expect(both(a, b)).toMatch(/my one$/);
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
    const [a, b] = devices(['two', { in: [QUOTE] }], 'one', many(100, QUOTE));
    const from = at(a, 'one') - 1;
    const { tr } = a.state;
    a.dispatch(tr.delete(from, from + 'one'.length + 2).insertText('my '.repeat(99), 2));
    expect(both(a, b)).toContain('| one |');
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
