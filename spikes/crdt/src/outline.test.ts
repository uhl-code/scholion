import { LoroDoc } from 'loro-crdt';
import { afterEach, describe, expect, it } from 'vitest';
import { Outline, type SectionId } from './outline.ts';
import { Names, startDevices, syncInto } from './testing/outline-script.ts';

const opened: LoroDoc[] = [];
afterEach(() => {
  for (const doc of opened.splice(0)) doc.free();
});

/** Three top-level sections on two devices; `swap` swaps their peer IDs. */
function threeSections(swap: boolean): { a: Outline; b: Outline; ids: SectionId[] } {
  const base = [0, 1, 2].map((index) => ({ parent: index, words: 1 }));
  const { a, b } = startDevices(base, swap, new Names());
  opened.push(a.doc, b.doc);
  return { a, b, ids: a.sections() };
}

function exchange(a: Outline, b: Outline): void {
  syncInto(b, a);
  syncInto(a, b);
  expect(b.view()).toEqual(a.view());
  expect(a.problems()).toEqual([]);
}

describe('the outline of the spike', () => {
  it('M00-10a puts a section at the index it is given, at the top level beside the hidden nodes too', () => {
    const doc = new LoroDoc();
    opened.push(doc);
    const outline = Outline.create(doc);
    const [x, y, z] = ['sec-0000000x', 'sec-0000000y', 'sec-0000000z'] as const;
    outline.createSection(x, { parent: null, index: 0 }, 'X');
    outline.createSection(y, { parent: null, index: 0 }, 'Y');
    outline.createSection(z, { parent: null, index: 1 }, 'Z');
    expect(outline.sections()).toEqual([y, z, x]);
    outline.moveSection(y, { parent: null, index: 2 });
    expect(outline.sections()).toEqual([z, x, y]);
    outline.moveSection(x, { parent: z, index: 0 });
    outline.moveSection(y, { parent: z, index: 0 });
    expect(outline.children(z)).toEqual([y, x]);
    outline.moveSection(x, { parent: z, index: 0 });
    expect(outline.children(z)).toEqual([x, y]);
    expect(outline.problems()).toEqual([]);
  });
});

describe('two devices that move the same sections at the same time', () => {
  it.each([false, true])(
    'M00-10a crossing moves (X under Y here, Y under X there) leave no cycle (peers swapped: %s)',
    (swap) => {
      const { a, b, ids } = threeSections(swap);
      const [x, y] = ids as [SectionId, SectionId];
      a.moveSection(x, { parent: y, index: 0 });
      b.moveSection(y, { parent: x, index: 0 });
      exchange(a, b);
      // Loro drops the move that would close the cycle; the other one stands.
      const xUnderY = a.children(y).includes(x);
      const yUnderX = a.children(x).includes(y);
      expect(xUnderY !== yUnderX).toBe(true);
    },
  );

  it('M00-10a a move made while the other device deleted the section can win: the section then stands outside the trash and still carries deletedAt', () => {
    const outcomes = [false, true].map((swap) => {
      const { a, b, ids } = threeSections(swap);
      const [x, y] = ids as [SectionId, SectionId];
      a.trashSection(x, '2026-12-07T12:00:00.000Z');
      b.moveSection(x, { parent: y, index: 0 });
      exchange(a, b);
      const { sections, trash } = a.view();
      // X is either in the trash or under Y, a top-level section.
      const candidates = [...trash, ...sections.flatMap((top) => top.children)];
      return {
        inTrash: a.inTrash(x),
        deletedAt: candidates.find(({ id }) => id === x)?.deletedAt,
      };
    });
    // Equal Lamport times: the peer ID decides, so each device's change wins in one order. The
    // move only changes the place, so when it wins the date of the deletion stays behind:
    // whether a section is deleted follows from its place alone (data-model.md, invariant 6).
    expect(outcomes).toContainEqual({ inTrash: true, deletedAt: '2026-12-07T12:00:00.000Z' });
    expect(outcomes).toContainEqual({ inTrash: false, deletedAt: '2026-12-07T12:00:00.000Z' });
  });
});
