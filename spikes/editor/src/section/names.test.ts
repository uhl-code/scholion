// Which blocks a change of the author names, and what it writes of their lines (M00-11m). A mark over
// thousands of line feeds takes a few bytes, but a name for one of them is a mark of its own, with all
// that the line says.
import { type Node, NodeRange } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import type { Value } from 'loro-crdt';
import { describe, expect, it } from 'vitest';
import {
  at,
  both,
  bytesOf,
  check,
  devices,
  enter,
  marked,
  node,
  placesOf,
  quote,
  run,
  type,
  valuesOf,
} from './blocks-testing.ts';
import { type Attributes, MAX_DEPTH } from './lines.ts';
import { BLOCKS, type Device, outlined } from './testing.ts';

const isNamed = (device: Device): boolean[] => valuesOf(device).map(({ id }) => Boolean(id));

describe('a letter', () => {
  const typeAtEnd = (device: Device, depth: number) => (): void => {
    device.dispatch(device.state.tr.insertText('y', device.state.doc.content.size - depth - 1));
  };

  it('M00-11m gives a name to the line it is in, and to no other of thousands that say a lot', () => {
    const long = 'x'.repeat(20_000);
    for (const value of [{ future: long }, { in: [{ type: 'aside', note: long }] }]) {
      const device = marked(1500, { id: '', ...value });
      // As Tiptap opens a section.
      const opened = BLOCKS.schema.nodeFromJSON(device.state.doc.toJSON());
      expect(opened.eq(device.stored())).toBe(true);
      const typing = typeAtEnd(device, 'in' in value ? 1 : 0);
      expect(bytesOf(device, typing)).toBeLessThan(21_000);
      expect(bytesOf(device, typing)).toBeLessThan(200);
      check(device);
      expect(isNamed(device).filter(Boolean)).toHaveLength(1);
      expect(isNamed(device).at(-1)).toBe(true);
    }
  });

  it('M00-11m gives a name to the line it is in, and to a few others that say little', () => {
    const device = marked(1500, { id: '' });
    expect(bytesOf(device, typeAtEnd(device, 0))).toBeLessThan(5000);
    check(device);
    expect(isNamed(device).filter(Boolean)).toHaveLength(51);
    expect(isNamed(device).at(-1)).toBe(true);
  });

  it('M00-11m gives lines and groups another name where one in front has the same', () => {
    const quoted = (later: string) => ({
      id: 'par-0000000p',
      in: [{ type: 'blockquote', id: 'par-0000000q', later }],
    });
    for (const [later, named] of [
      ['', [0, 1, 1]],
      // Too much to be written again for a name alone.
      ['x'.repeat(600), [0, 0, 0]],
    ] as const) {
      const value = quoted(later);
      const [a, b] = devices(['one', value], 'two', ['three', value], ['four', value]);
      type(a, 'two', 'my ');
      expect(both(a, b)).toBe('blockquote(one) | my two | blockquote(three, four)');
      const [one, , ...rest] = valuesOf(b).map(({ id, in: place }) => [
        id,
        (place as { id: string }[] | undefined)?.[0]?.id,
      ]);
      expect([one, ...rest].map((names) => Number(names?.[0] !== value.id))).toEqual(named);
      expect([one, ...rest].map((names) => Number(names?.[1] !== 'par-0000000q'))).toEqual(named);
      // Where the author types, the line gets its own in any case.
      type(a, 'four', 'my ');
      both(a, b);
      expect(valuesOf(b).at(-1)?.['id']).not.toBe(value.id);
      expect(placesOf(b).at(-1)).toEqual(placesOf(b).at(-2));
    }
  });
});

describe('lines that say a lot', () => {
  const long = 'x'.repeat(20_000);

  it('M00-11m get a name where the author splits one, and keep what they say', () => {
    const item = { type: 'bulletList', id: 'par-0000000x', later: 'x'.repeat(3000) };
    const [a, b] = devices(['one', { id: '', in: [item] }], ['two', { id: '', in: [item] }]);
    run(a, enter, 'wo');
    expect(both(a, b)).toBe('bulletList(listItem(one, t), listItem(wo))');
    expect(isNamed(a)).toEqual([false, true, true]);
    expect(placesOf(a).slice(0, 2)).toEqual([[item], [item]]);
  });

  it('M00-11m in a quote without a name share it once there are two of them', () => {
    const quoted = { in: [{ type: 'blockquote', id: '', later: 'x'.repeat(3000) }] };
    const [a, b] = devices(['one', quoted], ['two', quoted]);
    run(a, enter, 'ne');
    expect(both(a, b)).toBe('blockquote(o, ne) | blockquote(two)');
  });

  it('M00-11m in two quotes of the same name stay apart when what was between them goes', () => {
    const quoted = { in: [{ type: 'blockquote', id: 'par-0000000q', later: 'x'.repeat(3000) }] };
    const [a, b] = devices(['one', quoted], 'two', ['three', quoted]);
    const from = at(a, 'two') - 1;
    a.dispatch(a.state.tr.delete(from, from + 'two'.length + 2));
    expect(both(a, b)).toBe('blockquote(one) | blockquote(three)');
  });

  it('M00-11m in a quote that says just little enough still show it once it has a name', () => {
    for (const [length, drawn] of [
      [4839, 'blockquote(o, ne)'],
      [4840, 'unknownGroup(o, ne)'],
    ] as const) {
      const quoted = { in: [{ type: 'blockquote', id: '', later: 'x'.repeat(length) }] };
      const [a, b] = devices(['one', quoted]);
      run(a, enter, 'ne');
      expect(both(a, b)).toBe(drawn);
    }
  });

  it('M00-11m keep an entry too long to be shown when another around or inside it changes', () => {
    const aside = { type: 'aside', note: long };
    const [a, b] = devices(
      ['one', { in: [{ type: 'blockquote', id: 'par-0000000q' }, aside] }],
      ['two', { in: [{ type: 'blockquote', id: 'par-0000000q' }, aside] }],
    );
    run(a, quote, 'one');
    a.dispatch(a.state.tr.setNodeAttribute(0, 'id', 'par-0000000r'));
    expect(both(a, b)).toBe('blockquote(unknownGroup(blockquote(one), two))');
    expect(placesOf(a)).toMatchObject([
      [{ id: 'par-0000000r' }, aside, { type: 'blockquote' }],
      [{ id: 'par-0000000r' }, aside],
    ]);
  });

  it('M00-11m keep such an entry when what is around it and inside it gets a name', () => {
    const aside = { type: 'aside', note: long };
    const unnamed = (type: string): Attributes => ({ type, id: '' });
    const place = [unnamed('blockquote'), aside, unnamed('blockquote')];
    const [a, b] = devices(['one', { in: place }], 'two');
    type(a, 'one', 'my ');
    both(a, b);
    const name = expect.stringMatching(/^par-.{8}$/) as string;
    expect(placesOf(b)[0]).toMatchObject([{ id: name }, aside, { id: name }]);
  });

  it('M00-11m keep such an entry when one change puts something around it and inside it', () => {
    const aside = { type: 'aside', note: long };
    const [a, b] = devices(['one', { in: [aside] }], 'two');
    const { tr } = a.state;
    const wrap = (depth: number, name: string): void => {
      const $start = tr.doc.resolve(at(a, 'one') + tr.steps.length);
      const range = new NodeRange($start, $start, depth);
      tr.wrap(range, [{ type: node(name) }]);
    };
    wrap(0, 'blockquote');
    wrap(2, 'theorem');
    wrap(3, 'blockquote');
    a.dispatch(tr);
    expect(both(a, b)).toBe('blockquote(unknownGroup(theorem(blockquote(one)))) | two');
    const [quote, theorem] = [{ type: 'blockquote' }, { type: 'theorem' }];
    expect(placesOf(a)[0]).toMatchObject([quote, aside, theorem, quote]);
  });

  it('M00-11m keep the right one of two such entries, whichever is dissolved', () => {
    const [outer, inner] = [
      { type: 'aside', note: long },
      { type: 'panel', note: long },
    ];
    for (const [depth, kept] of [
      [2, outer],
      [1, inner],
    ] as const) {
      const [a, b] = devices(['one', { in: [outer, inner] }], 'two');
      const { tr } = a.state;
      const $one = tr.doc.resolve(at(a, 'one'));
      a.dispatch(tr.lift(new NodeRange($one, $one, depth), depth - 1));
      expect(both(a, b)).toBe('unknownGroup(one) | two');
      expect(placesOf(a)[0]).toEqual([kept]);
    }
  });

  describe('of which some are in a group that is split', () => {
    const quote = { type: 'blockquote', id: 'par-0000000q' };
    const aside = { type: 'aside', note: long };
    const panel = { type: 'panel', note: long };
    const around = { type: 'blockquote', id: 'par-0000000w' };
    /** The line with these words, and so many of the groups around it. */
    const rangeAt = ({ doc }: Transaction, text: string, groups: number): NodeRange => {
      let $pos = doc.resolve(0);
      doc.descendants((inner, pos) => {
        if (inner.text === text) $pos = doc.resolve(pos);
      });
      return new NodeRange($pos, $pos, $pos.depth - 1 - groups);
    };
    const wrap = (tr: Transaction, text: string, groups: number): void => {
      const type = node(around.type);
      tr.wrap(rangeAt(tr, text, groups), [{ type, attrs: { id: around.id } }]);
    };

    it('M00-11m keep them where the second part loses what stood around it', () => {
      const place = [quote, aside, panel];
      const [a, b] = devices(
        ['one', { in: place }],
        ['two', { in: place }],
        ['three', { in: place }],
      );
      const { tr } = a.state;
      tr.lift(rangeAt(tr, 'two', 0), 0);
      tr.lift(rangeAt(tr, 'three', 2), 0);
      a.dispatch(tr);
      expect(both(a, b)).toMatch(/^blockquote.* \| two \| unknownGroup\(unknownGroup\(three\)\)$/);
      expect(placesOf(a)).toEqual([place, undefined, [aside, panel]]);
    });

    it('M00-11m keep them where another starts behind what was taken out', () => {
      const [a, b] = devices(
        ['one', { in: [aside] }],
        ['two', { in: [aside] }],
        ['three', { in: [aside, panel] }],
      );
      const { tr } = a.state;
      tr.lift(rangeAt(tr, 'two', 0), 0);
      wrap(tr, 'three', 0);
      a.dispatch(tr);
      both(a, b);
      expect(placesOf(a)).toEqual([[aside], undefined, [aside, panel, around]]);
    });

    it('M00-11m keep them where something is put around the second part', () => {
      const place = [aside, panel];
      const [a, b] = devices(
        ['one', { in: place }],
        ['two', { in: place }],
        ['three', { in: place }],
      );
      const { tr } = a.state;
      tr.lift(rangeAt(tr, 'two', 0), 1);
      wrap(tr, 'three', 1);
      a.dispatch(tr);
      both(a, b);
      expect(placesOf(a)).toEqual([place, [aside], [aside, around, panel]]);
    });

    it('M00-11m keep them in a cell and in an item', () => {
      const cell = { type: 'table', id: 'tbl-0000000t', row: 'par-0000000r', cell: 'par-0000000c' };
      for (const group of [cell, { type: 'bulletList', id: 'par-0000000i' }]) {
        const [a, b] = devices(['one', { in: [group, aside] }], 'two');
        const { tr } = a.state;
        wrap(tr, 'one', 1);
        a.dispatch(tr);
        both(a, b);
        expect(placesOf(a)[0]).toMatchObject([group, around, aside]);
      }
    });
  });

  it('M00-11m keep the levels too deep to be drawn when one above gets its name', () => {
    const quotes = Array.from({ length: MAX_DEPTH + 6 }, (_, index) => ({
      type: 'blockquote',
      id: index === 3 ? '' : `par-000000${String(index + 10)}`,
    }));
    const [a, b] = devices(['one', { in: quotes }], 'two');
    type(a, 'one', 'my ');
    both(a, b);
    const names = (placesOf(a)[0] as { id: string }[]).map(({ id }) => id);
    expect(names[3]).toMatch(/^par-.{8}$/);
    expect(names.with(3, '')).toEqual(quotes.map(({ id }) => id));
    // Out of the outermost one: those that were not drawn must not come into sight.
    const { tr } = a.state;
    const first = tr.doc.firstChild;
    if (first) a.dispatch(tr.replaceWith(0, first.nodeSize, first.content));
    both(a, b);
    expect(placesOf(a)[0]).toHaveLength(MAX_DEPTH - 1);
  });

  it('M00-11m with an entry nested deeper than can be written can be split', () => {
    let deep: Value = 'x';
    for (let depth = 0; depth < 1200; depth += 1) deep = [deep];
    const [a, b] = devices(['one', { in: [{ type: 'blockquote', id: '' }, deep] }]);
    run(a, enter, 'ne');
    expect(both(a, b)).toBe('blockquote(unknownGroup(o, ne))');
    expect(placesOf(b)).toMatchObject([
      [{}, null],
      [{}, null],
    ]);
  });
});

describe('a change of the author', () => {
  it('M00-11m is refused where a theorem would be of a kind too long to be read again', () => {
    const [a, b] = devices('one');
    const proof = (kind: string) =>
      a.state.tr.insert(
        0,
        node('theorem').create(
          { kind },
          ['two', 'three'].map((text) => node('paragraph').create(null, BLOCKS.schema.text(text))),
        ),
      );
    a.dispatch(proof('k'.repeat(6000)));
    expect(both(a, b)).toBe('one');
    a.dispatch(proof('k'.repeat(1000)));
    expect(both(a, b)).toBe('theorem(two, three) | one');
  });

  it('M00-11m gives a copy of a quote a name of its own, wherever it is pasted', () => {
    const quoted = { in: [{ type: 'blockquote', id: 'par-0000000q', later: 'x'.repeat(600) }] };
    for (const isInFront of [true, false]) {
      const [a, b] = devices('one', ['two', quoted], ['three', quoted], 'four');
      const { doc, tr } = a.state;
      // With more typed in the same change than the copy is long, which moves it.
      const copy = tr.insert(isInFront ? 0 : doc.content.size, doc.child(1));
      a.dispatch(copy.insertText('my '.repeat(9), isInFront ? copy.doc.content.size - 1 : 1));
      both(a, b);
      const names = placesOf(b).map((place) => (place as { id: string }[] | undefined)?.[0]?.id);
      expect(names.filter((name) => name === 'par-0000000q')).toHaveLength(2);
      expect(names.indexOf('par-0000000q')).toBe(isInFront ? 3 : 1);
      expect(new Set(names.filter(Boolean)).size).toBe(2);
    }
  });

  it('M00-11m gives every group a name, however many there are', () => {
    const [a, b] = devices('one');
    const two = ['x', 'y'].map((text) => node('paragraph').create(null, BLOCKS.schema.text(text)));
    const quotes = Array.from({ length: 200 }, () => node('blockquote').create(null, two));
    a.dispatch(a.state.tr.insert(a.state.doc.content.size, quotes));
    both(a, b);
    expect(outlined(b.state.doc)).toBe(
      ['one', ...quotes.map(() => 'blockquote(x, y)')].join(' | '),
    );
    expect(at(a, 'one')).toBe(1);
  });

  it('M00-11m gives every block in a list and in an unknown group a name, however many there are', () => {
    const [a, b] = devices(['one', { in: [{ type: 'aside' }] }]);
    const words = (): Node => node('paragraph').create(null, BLOCKS.schema.text('x'));
    const items = Array.from({ length: 40 }, () =>
      node('listItem').create(null, [words(), words()]),
    );
    a.dispatch(a.state.tr.insert(1, node('bulletList').create(null, items)));
    expect(both(a, b)).toBe(
      `unknownGroup(bulletList(${items.map(() => 'listItem(x, x)').join(', ')}), one)`,
    );
    expect(isNamed(b)).not.toContain(false);
  });
});
