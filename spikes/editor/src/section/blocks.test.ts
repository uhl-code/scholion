// What the blocks of a section promise as lines of one Loro text (M00-11m), each promise by itself;
// the property that mixes them is in blocks.prop.test.ts, what other versions and files bring in
// content.test.ts.
import { joinBackward, lift, setBlockType } from '@tiptap/pm/commands';
import type { Node } from '@tiptap/pm/model';
import {
  addColumnAfter,
  addRowAfter,
  addRowBefore,
  deleteColumn,
  deleteRow,
  splitCell,
} from '@tiptap/pm/tables';
import { UndoManager } from 'loro-crdt';
import { describe, expect, it } from 'vitest';
import { sync } from '../testing/bound-device.ts';
import { onWholeGrid } from './blocks.ts';
import {
  at,
  both,
  bullets,
  check,
  devices,
  enter,
  type Line,
  merge,
  node,
  numbers,
  placesOf,
  quote,
  raise,
  run,
  sink,
  table,
  theorem,
  type,
  valuesOf,
} from './blocks-testing.ts';
import type { Attributes } from './lines.ts';
import { type Device, outlined } from './testing.ts';

describe('one device', () => {
  it('M00-11m makes lists, moves items in and out, and splits and joins them', () => {
    const [a, b] = devices('one', 'two', 'three');
    run(a, bullets, 'one', 'three');
    expect(both(a, b)).toBe('bulletList(listItem(one), listItem(two), listItem(three))');
    run(a, sink, 'two');
    expect(both(a, b)).toBe(
      'bulletList(listItem(one, bulletList(listItem(two))), listItem(three))',
    );
    run(a, enter, 'wo');
    expect(both(a, b)).toBe(
      'bulletList(listItem(one, bulletList(listItem(t), listItem(wo))), listItem(three))',
    );
    run(a, raise, 'wo');
    run(a, raise, 'three');
    expect(both(a, b)).toBe(
      'bulletList(listItem(one, bulletList(listItem(t))), listItem(wo)) | three',
    );
    run(a, numbers, 'three');
    expect(both(a, b)).toMatch(/ \| orderedList\(listItem\(three\)\)$/);
    run(a, raise, 't');
    run(a, joinBackward, 'wo');
    run(a, joinBackward, 'wo');
    expect(both(a, b)).toMatch(/^bulletList\(listItem\(one\), listItem\(two\)\) \| /);
  });

  it('M00-11m puts quotes, theorems, code, formulas, figures and tables among the paragraphs', () => {
    const [a, b] = devices('one', 'two', 'three', 'four', 'five', 'x^2', 'six');
    run(a, setBlockType(node('displayMath')), 'x^2');
    run(a, setBlockType(node('minorHeading')), 'six');
    run(a, quote, 'one', 'two');
    run(a, theorem, 'three');
    run(a, setBlockType(node('codeBlock'), { language: 'ts' }), 'four');
    run(a, setBlockType(node('figure'), { image: 'sha', alt: 'A tree' }), 'five');
    a.dispatch(a.state.tr.insert(0, table(['1', '2'], ['3', '4'])));
    expect(both(a, b)).toBe(
      'table(tableRow(tableCell(1), tableCell(2)), tableRow(tableCell(3), tableCell(4))) | ' +
        'blockquote(one, two) | theorem(three) | codeBlock:four | figure:five | ' +
        'displayMath:x^2 | minorHeading:six',
    );
    const prefixes = b.state.doc.children.map(({ attrs }) => String(attrs['id']).slice(0, 4));
    expect(prefixes).toEqual(['tbl-', 'par-', 'thm-', 'par-', 'fig-', 'eqn-', 'par-']);
    expect(b.state.doc.child(2).attrs).toMatchObject({ kind: 'lemma' });
    expect(b.state.doc.child(4).attrs).toMatchObject({ image: 'sha', alt: 'A tree' });
    run(a, lift, 'one');
    run(a, setBlockType(node('paragraph')), 'four');
    expect(both(a, b)).toMatch(/ \| one \| blockquote\(two\) \| theorem\(three\) \| four \|/);
  });
});

describe('a block of code', () => {
  it('M00-11m is one line, and the line feeds in it are text', () => {
    const [a, b] = devices('one', 'two');
    run(a, setBlockType(node('codeBlock'), { language: 'ts' }), 'one');
    type(a, 'ne', '\n  \n');
    expect(both(a, b)).toBe('codeBlock:o\n  \nne | two');
    expect(a.text.toString()).toBe('\no\n  \nne\ntwo');
    expect(placesOf(a)).toHaveLength(2);
  });
});

describe('at the same time', () => {
  it('M00-11m one changes what a theorem is, the other writes a line in it: one theorem, as its first line says', () => {
    const [a, b] = devices('one', 'two');
    run(a, theorem, 'one', 'two');
    sync(a, b);
    a.dispatch(a.state.tr.setNodeAttribute(0, 'kind', 'proof'));
    run(b, enter, 'wo');
    expect(both(a, b)).toBe('theorem(one, t, wo)');
    expect(a.state.doc.firstChild?.attrs['kind']).toBe('proof');
  });

  it('M00-11m one makes a list of what the other types in, splits and joins: every word stays', () => {
    const [a, b] = devices('one', 'two', 'three', 'four');
    run(a, bullets, 'one', 'three');
    type(b, 'two', 'my ');
    run(b, enter, 'hree');
    run(b, joinBackward, 'four');
    expect(both(a, b)).toBe('bulletList(listItem(one), listItem(my two), listItem(t)) | hreefour');
  });

  it('M00-11m one indents an item, the other splits it: the new one stays outside', () => {
    const [a, b] = devices('one', 'two');
    run(a, bullets, 'one', 'two');
    sync(a, b);
    run(a, sink, 'two');
    run(b, enter, 'wo');
    expect(both(a, b)).toBe('bulletList(listItem(one, bulletList(listItem(t))), listItem(wo))');
  });

  it('M00-11m both change the form of the same lines: one form stands, and every word', () => {
    const [a, b] = devices('one', 'two');
    run(a, bullets, 'one', 'two');
    run(b, quote, 'one', 'two');
    type(b, 'two', 'my ');
    expect(both(a, b)).toMatch(
      /^(bulletList\(listItem\(one\), listItem\(my two\)\)|blockquote\(one, my two\))$/,
    );
  });

  it('M00-11m records a limit: a row and a column added at the same time leave a grid with gaps, every word in it', () => {
    const [a, b] = devices('one');
    a.dispatch(a.state.tr.insert(0, table(['1', '2'], ['3', '4'])));
    sync(a, b);
    run(a, addRowAfter, '3');
    run(b, addColumnAfter, '4');
    type(b, '4', 'four');
    const cells = (doc: Node): number[] =>
      doc.firstChild?.children.map(({ childCount }) => childCount) ?? [];
    both(a, b);
    // The new cell of the last row stands behind the new row, and is a row of its own.
    expect(cells(a.state.doc)).toEqual([3, 2, 2, 1]);
    // Whoever writes in the table next fills the gaps: at the end of a row, not where they are.
    type(b, '1', 'one');
    expect(both(a, b)).toContain('tableCell(four4)');
    expect(cells(a.state.doc)).toEqual([3, 3, 3, 3]);
  });

  it('M00-11m one takes away the row the other writes in: the words stay in the table', () => {
    const [a, b] = devices('one');
    a.dispatch(a.state.tr.insert(0, table(['1', '2'], ['3', '4'], ['5', '6'])));
    sync(a, b);
    run(a, deleteRow, '3');
    run(a, deleteColumn, '2');
    type(b, '3', 'three');
    expect(both(a, b)).toMatch(/^table\(tableRow\(.*three.*\)\) \| one$/);
  });
});

describe('moving', () => {
  it('M00-11m records a limit: merging cells moves words, so what the other types in them stays apart', () => {
    const [a, b] = devices('one');
    a.dispatch(a.state.tr.insert(0, table(['1', '2'])));
    sync(a, b);
    merge(a, '1', '2');
    type(b, '2', 'new');
    expect(both(a, b)).toBe('table(tableRow(tableCell(1, 2new))) | one');
  });

  it('M00-11m records a limit: cells both merge keep their words twice', () => {
    const [a, b] = devices('one');
    a.dispatch(a.state.tr.insert(0, table(['1', '2'])));
    sync(a, b);
    merge(a, '1', '2');
    merge(b, '1', '2');
    expect(both(a, b)).toBe('table(tableRow(tableCell(1, 2, 2))) | one');
  });

  it('M00-11m records a limit: a moved line has only what this version knows', () => {
    const [a, b] = devices(['one', { type: 'chart', data: [1] }], 'two');
    const line = a.state.doc.child(0);
    a.dispatch(a.state.tr.delete(0, line.nodeSize).insert(5, line));
    expect(both(a, b)).toBe('two | one');
    expect(valuesOf(a)[1]).toEqual({ id: 'par-00000001' });
  });
});

describe('a table', () => {
  const grid = (device: Device): string[] =>
    device.state.doc.firstChild?.children.map((row) =>
      row.children
        .map(({ attrs, textContent }) => {
          const { colspan, rowspan } = attrs as Record<string, number>;
          return `${textContent}:${String(colspan)}x${String(rowspan)}`;
        })
        .join(' '),
    ) ?? [];

  it('M00-11m takes out a row whose cells all went into the one above', () => {
    const [a, b] = devices('one');
    a.dispatch(a.state.tr.insert(0, table(['1', '2'], ['3', '4'], ['5', '6'])));
    merge(a, '1', '4');
    both(a, b);
    expect(grid(b)).toEqual(['1234:2x1', '5:1x1 6:1x1']);
  });

  it('M00-11m takes no command while the selection reaches out of it', () => {
    const [a, b] = devices('one');
    a.dispatch(a.state.tr.insert(0, table(['1', '2'])));
    a.dispatch(a.state.tr.setNodeMarkup(2, undefined, { colspan: 2 }));
    expect(() => a.run(splitCell, at(a, '1'), at(a, 'one'))).toThrow('No cell found');
    expect(a.run(onWholeGrid(splitCell), at(a, '1'), at(a, 'one'))).toBe(false);
    both(a, b);
  });

  it('M00-11m with gaps is filled by the command that needs a whole one, in the same change', () => {
    const cell = (row: string, name: string): Attributes => ({
      in: [
        { type: 'table', id: 'tbl-0000000t', row: `par-0000000${row}`, cell: `par-0000000${name}` },
      ],
    });
    const [a, b] = devices(['1', cell('1', 'a')], ['2', cell('2', 'b')], ['3', cell('2', 'c')]);
    // By itself it would put the new row into the first one, which is refused.
    a.run(addRowBefore, at(a, '1'));
    expect(grid(a)).toEqual(['1:1x1', '2:1x1 3:1x1']);
    run(b, onWholeGrid(addRowBefore), '1');
    check(b);
    // A guess: nothing says which column a cell is in, and here the author may have meant the first.
    expect(grid(b)).toEqual([':1x1 :1x1', ':1x1 1:1x1', '2:1x1 3:1x1']);
  });
});

describe('what the lines of a theorem say of it', () => {
  const kindOf = (device: Device): unknown =>
    device.state.doc.children.find((block) => block.type.name === 'theorem')?.attrs['kind'];

  const proof = (text: string, kind: string): Line => [
    text,
    { in: [{ type: 'theorem', id: 'thm-0000000t', kind }] },
  ];

  it('M00-11m stays as its author sees it when the first line goes, which alone said so', () => {
    const [a, b] = devices('one', 'two', 'three');
    run(a, theorem, 'one', 'two');
    sync(a, b);
    a.dispatch(a.state.tr.setNodeAttribute(0, 'kind', 'proof'));
    run(b, enter, 'e');
    expect(both(a, b)).toBe('theorem(on, e, two) | three');
    const said = [[{ kind: 'proof' }], [{ kind: 'lemma' }], [{ kind: 'proof' }]];
    expect(placesOf(a).slice(0, 3)).toMatchObject(said);
    a.dispatch(a.state.tr.delete(1, 5));
    expect(both(a, b)).toBe('theorem(e, two) | three');
    expect([kindOf(a), kindOf(b)]).toEqual(['proof', 'proof']);
  });

  it('M00-11m stays as its author sees it when the first line joins the paragraph before', () => {
    const [a, b] = devices('zero', proof('one', 'proof'), proof('two', 'lemma'));
    a.dispatch(a.state.tr.delete(at(a, 'ro'), at(a, 'ne')));
    expect(both(a, b)).toBe('zene | theorem(two)');
    expect([kindOf(a), kindOf(b)]).toEqual(['proof', 'proof']);
  });

  it('M00-11m changes with the first line when another device takes that away', () => {
    const [a, b] = devices(proof('one', 'proof'), proof('two', 'lemma'), 'three');
    expect(kindOf(a)).toBe('proof');
    b.text.delete(0, 4);
    b.doc.commit();
    a.doc.import(b.doc.export({ mode: 'update' }));
    expect(outlined(a.state.doc)).toBe('theorem(two) | three');
    expect(kindOf(a)).toBe('lemma');
    check(a);
  });
});

describe('undo', () => {
  it('M00-11m takes back a list and leaves what the other device typed into it', () => {
    const [a, b] = devices('one', 'two');
    const history = new UndoManager(a.doc, { mergeInterval: 0, excludeOriginPrefixes: ['sys:'] });
    run(a, bullets, 'one', 'two');
    sync(a, b);
    type(b, 'two', 'my ');
    run(b, enter, 'wo');
    sync(a, b);
    history.undo();
    expect(both(a, b)).toBe('one | my t | bulletList(listItem(wo))');
    history.redo();
    expect(both(a, b)).toBe('bulletList(listItem(one), listItem(my t), listItem(wo))');
  });
});
