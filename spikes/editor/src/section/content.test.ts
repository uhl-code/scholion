// What the blocks of a section do with lines they did not write (M00-11m): those of a newer version,
// and of a file made to stop the editor.
import { EditorState } from '@tiptap/pm/state';
import { addColumnBefore, TableMap, toggleHeaderRow } from '@tiptap/pm/tables';
import { LoroDoc, type Value } from 'loro-crdt';
import { describe, expect, it } from 'vitest';
import { onWholeGrid } from './blocks.ts';
import {
  at,
  both,
  bullets,
  check,
  devices,
  enter,
  type Line,
  marked,
  node,
  open,
  placesOf,
  quote,
  run,
  sink,
  theorem,
  type,
  valuesOf,
} from './blocks-testing.ts';
import { MAX_SPAN } from './grid.ts';
import { type Attributes, blocksOf, isShallow, MAX_DEPTH } from './lines.ts';
import { applyDelta } from './read.ts';
import { BLOCKS, outlined, SECTION } from './testing.ts';
import { configureText, type TextDelta } from './text.ts';

describe('the limits of reading', () => {
  it('M00-11m nothing is nested deeper than it can be read again', () => {
    const [a, b] = devices('one', 'two');
    for (let depth = 0; depth < MAX_DEPTH; depth += 1) run(a, quote, 'one');
    const deepest = both(a, b);
    a.run(quote, at(a, 'one'));
    expect(both(a, b)).toBe(deepest);
  });

  it('M00-11m no table grows beyond what it can be read again', () => {
    const cell = (row: string, index: number, colspan: number): Line => [
      'x',
      {
        in: [
          {
            type: 'table',
            id: 'tbl-0000000t',
            row: `par-0000000${row}`,
            cell: `par-00000${String(index).padStart(3, '0')}`,
            colspan,
          },
        ],
      },
    ];
    const [a, b] = devices(
      ...Array.from({ length: 200 }, (_, index) => cell('r', index, MAX_SPAN)),
    );
    const largest = both(a, b);
    expect(largest).not.toContain('unknownGroup');
    const more = node('tableCell').create(null, node('paragraph').create());
    a.dispatch(a.state.tr.insert(2, more));
    expect(both(a, b)).toBe(largest);
    const [wide, other] = devices(cell('r', 0, MAX_SPAN));
    expect(wide.run(onWholeGrid(addColumnBefore), 4)).toBe(true);
    wide.dispatch(wide.state.tr.setNodeAttribute(2, 'colspan', MAX_SPAN + 1));
    both(wide, other);
    // With a thousand gaps and more, filling them would stop the browser.
    const [c] = devices(
      ...Array.from({ length: 11 }, (_, index) => cell('r', index, MAX_SPAN)),
      cell('s', 500, 1),
    );
    expect(outlined(c.state.doc)).toContain('unknownGroup');
  });

  it('M00-11m a cell that reaches through many rows leaves no gaps in them', () => {
    const places = (row: number): Value[] => {
      const name = (index: number): string => `par-${String(index).padStart(8, '0')}`;
      const own = { type: 'table', id: 'tbl-0000000t', row: name(row) };
      const cells = Array.from({ length: 11 }, (_, index) => ({
        ...own,
        cell: name(1000 + row * 11 + index),
        ...(row === 0 && index === 0 ? { colspan: 6, rowspan: MAX_SPAN } : {}),
      }));
      return row === 0 ? cells : cells.slice(1);
    };
    const lines = Array.from({ length: MAX_SPAN }, (_, row) => places(row)).flat();
    const [a] = devices(...lines.map((place): Line => ['x', { in: [place] }]));
    expect(outlined(a.state.doc)).not.toContain('unknownGroup');
    const table = a.state.doc.firstChild;
    expect(table && TableMap.get(table)).toMatchObject({ width: 16, height: 100, problems: null });
  });

  const read = (...lines: readonly Line[]): string =>
    outlined(
      BLOCKS.schema.node(
        'doc',
        null,
        blocksOf(
          BLOCKS.schema,
          lines.map(([text, value = {}]) => ({
            value,
            content: [BLOCKS.schema.text(String(text))],
          })),
        ),
      ),
    );

  it('M00-11m what one mark says of thousands of lines is read once', () => {
    const later = Array.from({ length: 8000 }, (_, index) => index);
    for (const kind of ['aside', 'bulletList']) {
      const { doc } = marked(8000, { in: [{ type: kind, later }] }).state;
      // It is too much to be written again with each line.
      expect(doc.children.map(({ attrs }) => attrs)).toEqual([{ raw: null }]);
    }
  });

  it('M00-11m what one mark says of thousands of atoms is read once', () => {
    const origin = new LoroDoc();
    configureText(origin);
    const text = origin.getText(SECTION);
    text.insert(0, '\uFFFC'.repeat(8000));
    const later = Array.from({ length: 8000 }, (_, index) => index);
    text.mark({ start: 0, end: 8000 }, 'atom:1', { type: 'later', later });
    origin.commit();
    expect(open(origin, 1n).state.doc.firstChild?.childCount).toBe(8000);
  });

  it('M00-11m names for many groups around many lines are written once for each line', () => {
    const device = marked(100, { in: [] });
    const quotes = Array.from({ length: MAX_DEPTH }, () => ({ type: node('blockquote') }));
    const { doc, tr } = device.state;
    const around = doc.resolve(1).blockRange(doc.resolve(doc.content.size - 1));
    const before = device.doc.opCount();
    if (around) device.dispatch(tr.wrap(around, quotes));
    check(device);
    expect(new Set(placesOf(device).map((place) => JSON.stringify(place))).size).toBe(1);
    // A mark has a start and an end: one where the line stands now, one with the names.
    expect(device.doc.opCount() - before).toBeLessThan(100 * 4 + 50);
  });

  it('M00-11m a change of many lines is read anew instead of in steps', () => {
    const lines = Array.from({ length: 2000 }, (_, index) => ({
      value: { id: `par-${String(index).padStart(8, '0')}` },
      content: [BLOCKS.schema.text('ab')],
    }));
    const state = EditorState.create({
      doc: BLOCKS.schema.node('doc', null, blocksOf(BLOCKS.schema, lines)),
    });
    const value = { id: 'par-0000000z' };
    const changes: readonly (readonly TextDelta[])[] = [
      [{ retain: 6000, attributes: { 'p:z': value } }],
      lines.flatMap(() => [{ retain: 1, attributes: { 'p:z': value } }, { retain: 2 }]),
      // Over letters only, in pieces: nothing to do, but every letter is looked at.
      lines.flatMap(() => [{ retain: 1 }, { retain: 2, attributes: { 'p:z': value } }]),
      lines.flatMap(() => [{ retain: 2 }, { delete: 1 }]),
      lines.flatMap(() => [{ retain: 2 }, { insert: 'x' }, { retain: 1 }]),
    ];
    for (const delta of changes) {
      const { tr } = state;
      let asked = 0;
      const stored = (): Attributes => {
        asked += 1;
        return { 'p:z': value };
      };
      expect(applyDelta(tr, delta, false, stored)).toBeUndefined();
      expect(tr.steps.length).toBeLessThan(1000);
      expect(asked).toBeLessThan(1000);
    }
  });

  it('M00-11m a table whose cells lie on each other, or with too many rows to look through, is no table', () => {
    const cell = (row: number, index: number, colspan: number, rowspan: number): Line => [
      'x',
      {
        in: [
          {
            type: 'table',
            id: 'tbl-0000000t',
            row: `par-${String(row).padStart(8, '0')}`,
            cell: `par-${String(10_000 + 2 * row + index)}000`,
            colspan,
            rowspan,
          },
        ],
      },
    ];
    // The repair would put up to a hundred cells in for each place that two of them want.
    const under = Array.from({ length: 9 }, (_, row) => cell(row + 1, 0, 100, 1));
    expect(read(cell(0, 0, 1, 1), cell(0, 1, 50, 10), ...under)).toMatch(/^unknownGroup/);
    // One cell that reaches down makes the library look through all rows above for each row.
    const rows = (count: number): Line[] =>
      Array.from({ length: count }, (_, row) => [
        ...(row === 1 ? [] : [cell(row, 0, 1, row === 0 ? 2 : 1)]),
        cell(row, 1, 1, 1),
      ]).flat();
    expect(read(...rows(2000))).toMatch(/^unknownGroup/);
    expect(read(...rows(900))).toMatch(/^table/);
  });

  it('M00-11m tables too large inside each other are read once each', () => {
    const huge = (depth: number, row: number): Value => ({
      type: 'table',
      id: `t${String(depth)}`,
      row: `r${String(row)}`,
      cell: `c${String(row)}`,
      colspan: MAX_SPAN,
      rowspan: MAX_SPAN,
    });
    const around = (depth: number): Value[] =>
      Array.from({ length: depth }, (_, outer) => huge(outer, 0));
    const lines = Array.from({ length: MAX_DEPTH }, (_, depth) =>
      [1, 2, 3, 4, 5].map((row): Line => ['x', { in: [...around(depth), huge(depth, row)] }]),
    );
    const [a] = devices(['x', { in: around(MAX_DEPTH) }], ...lines.toReversed().flat());
    expect(outlined(a.state.doc)).toMatch(/^unknownGroup\(unknownGroup\(/);
  });
});

describe('content', () => {
  it('M00-11m of a newer version stays when the lines are edited: kinds, attributes and groups', () => {
    const newer = { type: 'exercise', id: 'exe-1', points: 3 };
    const [a, b] = devices(
      ['one', { in: [newer] }],
      ['two', { in: [newer, { type: 'bulletList', id: 'par-0000000z', level: 'x' }] }],
      ['three', { type: 'chart', data: [1, 2] }],
    );
    expect(both(a, b)).toBe('unknownGroup(one, bulletList(listItem(two))) | three');
    type(a, 'one', 'my ');
    run(a, enter, 'wo');
    run(a, bullets, 'three');
    both(a, b);
    expect(valuesOf(a)).toMatchObject([
      { in: [newer] },
      { in: [newer, { type: 'bulletList', id: 'par-0000000z', level: 'x' }] },
      { in: [newer, { type: 'bulletList' }] },
      { type: 'chart', data: [1, 2], in: [{ type: 'bulletList' }] },
    ]);
  });

  it('M00-11m that no version writes is drawn, too, and typing in it is stored', () => {
    let deep: Value = 'x';
    for (let depth = 0; depth < 1200; depth += 1) deep = [deep];
    const quotes = Array.from({ length: 4000 }, (_, index) => ({
      type: 'blockquote',
      id: `q${String(index)}`,
    }));
    const [a, b] = devices(
      ['one', { in: 'nowhere' }],
      ['two', { in: [null, 7, { type: 'table' }, { type: 'listItem', id: 'x' }] }],
      [
        'three',
        {
          in: [
            { type: 'doc', id: 'x' },
            { type: '__proto__', id: 'y' },
          ],
        },
      ],
      [
        'four',
        { in: [{ type: 'table', id: 't', row: 'r', cell: 'c', colspan: 1e9, rowspan: -1 }] },
      ],
      ['five', { type: 'table', in: [deep] }],
      ['six', { type: 'text', in: quotes }],
      ['seven', { type: 'figure', image: deep, later: deep }],
    );
    // Whatever walks the document by recursion never meets what is nested without end.
    a.state.doc.descendants(({ attrs }) => {
      for (const value of Object.values(attrs)) expect(isShallow(value as Value)).toBe(true);
    });
    const words = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];
    for (const word of words) type(a, word, 'my ');
    const text = both(a, b);
    for (const word of words) expect(text).toContain(`my ${word}`);
    // Nor is it written again with a change of the line.
    run(a, quote, 'seven');
    both(a, b);
    for (const value of valuesOf(a).slice(-1)) expect(isShallow(value)).toBe(true);
  });

  it('M00-11m nested deeper than this version draws stays while the line stands where it is', () => {
    const quotes = Array.from({ length: 30 }, (_, index) => ({
      type: 'blockquote',
      id: `par-000000${String(index + 10)}`,
    }));
    const [a, b] = devices(['one', { id: '', in: quotes }], 'two');
    type(a, 'one', 'my ');
    both(a, b);
    expect(valuesOf(a)[0]?.['id']).toMatch(/^par-.{8}$/);
    expect(placesOf(a)[0]).toEqual(quotes);
  });

  it('M00-11m without a name takes in no line of another device', () => {
    const cell = { type: 'table', id: 'tbl-0000000t', row: 'par-0000000r', cell: '' };
    for (const [place, drawn] of [
      [{ type: 'blockquote', id: '' }, 'blockquote(one) | blockquote(new) | two'],
      [cell, 'table(tableRow(tableCell(one), tableCell(new))) | two'],
    ] as const) {
      const [a] = devices(['one', { in: [place] }], 'two');
      const other = new LoroDoc();
      configureText(other);
      other.import(a.doc.export({ mode: 'snapshot' }));
      other
        .getText(SECTION)
        .applyDelta([
          { retain: 4 },
          { insert: '\n', attributes: { 'p:z': { id: 'par-0000000z', in: [place] } } },
          { insert: 'new' },
        ]);
      a.doc.import(other.export({ mode: 'update' }));
      expect(outlined(a.state.doc)).toBe(drawn);
      check(a);
    }
  });

  it('M00-11m without names is drawn line by line, and gets them with the next change', () => {
    const [a, b] = devices(
      ['one', { in: [{ type: 'bulletList' }] }],
      ['two', { in: [{ type: 'bulletList', id: '' }] }],
      ['three', { in: [{ type: 'blockquote' }] }],
      ['four', { in: [{ type: 'blockquote' }] }],
    );
    const text = 'bulletList(listItem(one), listItem(two)) | blockquote(three) | blockquote(four)';
    expect(both(a, b)).toBe(text);
    type(a, 'one', 'my ');
    expect(both(a, b)).toBe(text.replace('one', 'my one'));
    const names = placesOf(b).map((place) => (place as { id: string }[])[0]?.id);
    expect(new Set(names).size).toBe(4);
    for (const name of names) expect(name).toMatch(/^par-.{8}$/);
  });

  it('M00-11m a table that only fills the memory is no table, and its words can be edited', () => {
    const cell = (row: number, column: number, colspan: number): Line => [
      `${String(row)}-${String(column)}`,
      {
        in: [
          {
            type: 'table',
            id: 'tbl-0000000t',
            row: `r${String(row)}`,
            cell: `c${String(row)}-${String(column)}`,
            colspan,
          },
        ],
      },
    ];
    // 306,000 places in the grid, from 110 lines; a few thousand would stop the browser.
    const [a, b] = devices(
      ...Array.from({ length: 60 }, (_, column) => cell(0, column, 100)),
      ...Array.from({ length: 50 }, (_, row) => cell(row + 1, 0, 1)),
    );
    type(a, '0-0', 'my ');
    run(a, enter, '50-0');
    expect(both(a, b)).toMatch(/^unknownGroup\(my 0-0\) \| unknownGroup\(0-1\)/);
    expect(placesOf(b)[1]).toMatchObject([{ type: 'table', cell: 'c0-1', colspan: 100 }]);
  });

  it('M00-11m of a newer version stays on an item, a cell and a quote that change themselves', () => {
    const [a, b] = devices(
      ['one', { in: [{ type: 'bulletList', id: 'par-0000000w' }] }],
      ['two', { in: [{ type: 'bulletList', id: 'par-0000000x', level: 'x' }] }],
      [
        'three',
        {
          in: [
            {
              type: 'table',
              id: 'tbl-0000000t',
              row: 'par-0000000r',
              cell: 'par-0000000c',
              tone: 1,
            },
          ],
        },
      ],
      ['four', { in: [{ type: 'blockquote', id: 'par-0000000y', source: 'src-1' }] }],
    );
    run(a, sink, 'two');
    run(a, onWholeGrid(toggleHeaderRow), 'three');
    run(a, theorem, 'four');
    both(a, b);
    expect(placesOf(a)).toMatchObject([
      [{ id: 'par-0000000w' }],
      [{ id: 'par-0000000w' }, { id: 'par-0000000x', level: 'x' }],
      [{ cell: 'par-0000000c', header: true, tone: 1 }],
      [{ type: 'blockquote', source: 'src-1' }, { type: 'theorem' }],
    ]);
  });

  it('M00-11m in a field this version knows, but not in this form, stays until the author changes it', () => {
    const [a, b] = devices(
      ['one', { type: 'figure', image: { sha: 'x' }, alt: { de: 'Baum' } }],
      ['two', { in: [{ type: 'theorem', id: 'thm-0000000t', kind: { en: 'Lemma' } }] }],
    );
    run(a, quote, 'one', 'two');
    both(a, b);
    expect(valuesOf(a)).toMatchObject([
      { type: 'figure', image: { sha: 'x' }, alt: { de: 'Baum' } },
      { in: [{ type: 'blockquote' }, { type: 'theorem', kind: { en: 'Lemma' } }] },
    ]);
    const figure = a.state.doc.firstChild?.firstChild;
    expect(JSON.stringify(figure?.type.spec.toDOM?.(figure))).not.toMatch(/object|sha|Baum/);
    a.dispatch(a.state.tr.setNodeAttribute(1, 'alt', 'A tree'));
    a.dispatch(a.state.tr.setNodeAttribute(at(a, 'two') - 2, 'kind', 'proof'));
    both(a, b);
    expect(valuesOf(a)).toMatchObject([
      { image: { sha: 'x' }, alt: 'A tree' },
      { in: [{}, { kind: 'proof' }] },
    ]);
  });

  it('M00-11m in a field of a cell that this version cannot read stays while the author types there', () => {
    const cell = { type: 'table', id: 'tbl-0000000t', row: 'par-0000000r', cell: 'par-0000000c' };
    const place = { ...cell, header: 'column', colspan: '2' };
    const [a, b] = devices(['one', { in: [place] }], 'two');
    type(a, 'one', 'my ');
    expect(both(a, b)).toBe('table(tableRow(tableCell(my one))) | two');
    expect(placesOf(b)[0]).toEqual([place]);
  });

  it('M00-11m in groups of a newer version without a name of their own stays together', () => {
    const [a, b] = devices(['one', { in: [{ type: 'aside' }] }], 'two', [
      'three',
      { in: [{ type: 'aside' }] },
    ]);
    run(a, enter, 'ne');
    expect(both(a, b)).toBe('unknownGroup(o, ne) | two | unknownGroup(three)');
    const from = at(a, 'two') - 1;
    a.dispatch(a.state.tr.delete(from, from + 'two'.length + 2));
    expect(both(a, b)).toBe('unknownGroup(o, ne, three)');
  });

  it('M00-11m in the same groups inside each other, come together in all of them', () => {
    const place = ['aside', 'box', 'note'].map((type) => ({ type }));
    const [a, b] = devices(['one', { in: place }], 'two', ['three', { in: place }]);
    const from = at(a, 'two') - 1;
    a.dispatch(a.state.tr.delete(from, from + 'two'.length + 2));
    expect(both(a, b)).toBe('unknownGroup(unknownGroup(unknownGroup(one, three)))');
  });
});
