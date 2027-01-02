import { afterEach, describe, expect, it } from 'vitest';
import {
  editBlockText,
  emptyTrash,
  insertBlock,
  removeBlocks,
  setBlocks,
  setSection,
} from '../commands/index.ts';
import type { SectionId, SectionRecords } from '../schema/section.ts';
import { type Device, exchange, must } from '../testing/outline-script.ts';
import { devices, freeDevices, nodeOf, shape, SOME, titles, top } from '../testing/outlines.ts';
import { shownInTrash } from './trash.ts';
import { sketchesOf } from '../testing/sketch-script.ts';
import type { BlockRef } from './sketch.ts';
import { writeMeta } from './meta.ts';

afterEach(freeDevices);

const DAY = 24 * 60 * 60 * 1_000;
/** When the clock of the tests stands still. */
const START = Date.UTC(2027, 0, 2, 9);
const trash = (at: Device): string[] => titles(shownInTrash(at.doc));
const blockIn = (at: Device, section: SectionId): BlockRef => {
  const block = sketchesOf(at).sections.get(section)?.blocks[0];
  if (block === undefined) throw new Error('no block');
  return { id: block.id, node: block.node };
};
/** As the author does it, who sees what is in the trash. */
const purge = (at: Device, ...ids: SectionId[]) => {
  const shown = new Map(shownInTrash(at.doc).map(({ id, words }) => [id, words]));
  return at.run(emptyTrash, {
    sections: ids.map((id) => ({ id, words: shown.get(id) ?? '' })),
  });
};
const addBlock = (at: Device, section: SectionId, text: string) =>
  must(at.run(insertBlock, { place: { parent: { section }, index: null }, text }));
const stored = (at: Device, id: SectionId) => nodeOf(at.doc, id).data.toJSON() as SectionRecords;
const dateOf = (at: Device, id: SectionId): unknown => stored(at, id).deleted?.at;

describe('what has been in the trash for long', () => {
  it('SKZ-05 a deleted section leaves the trash when the project opens after 30 days', () => {
    const { a, ids } = devices(['X', 'Y']);
    a.trash(ids.X);
    a.reopen(START + 30 * DAY - 1);
    expect(trash(a)).toEqual(['X']);
    a.reopen(START + 30 * DAY);
    expect(trash(a)).toEqual([]);
    expect(a.layer.canUndo).toBe(false);
    // Nothing is deleted from the document for that, and nothing is written again.
    expect(titles(a.outline.trash)).toEqual(['X']);
    const before = a.doc.opCount();
    a.reopen(START + 90 * DAY);
    expect(a.doc.opCount()).toBe(before);
    expect(titles(a.outline.sections)).toEqual(['Y']);
  });

  it('M01-01c without a date, or with one that cannot be right, the 30 days begin when that is seen', () => {
    const now = START + 100 * DAY;
    for (const date of [null, 'yesterday', '1970-01-01T00:00:00.000Z']) {
      const { a, ids } = devices(['X']);
      a.trash(ids.X);
      const { data } = nodeOf(a.doc, ids.X);
      if (date === null) data.delete('deleted');
      else data.set('deleted', { at: date, words: stored(a, ids.X).deleted?.words });
      a.commit('sys:foreign');
      a.reopen(now);
      expect([trash(a), dateOf(a, ids.X)]).toEqual([['X'], new Date(now).toISOString()]);
      a.reopen(now + 29 * DAY);
      expect(trash(a)).toEqual(['X']);
      a.reopen(now + 30 * DAY);
      expect(trash(a)).toEqual([]);
    }
  });

  it('M01-01c a project without a date of its own, or with one to come, does not stand in the way', () => {
    for (const createdAt of [null, '2099-01-01T00:00:00.000Z']) {
      const { a, ids } = devices(['X']);
      a.trash(ids.X);
      writeMeta(a.doc, { createdAt });
      a.commit('sys:foreign');
      a.reopen(START + 30 * DAY);
      expect(trash(a)).toEqual([]);
    }
  });

  it('M01-01c what another device adds shortly before the 30 days are over is there for as long', () => {
    const { a, b, ids } = devices(['X']);
    a.trash(ids.X);
    b.write(ids.X, 'late');
    a.reopen(START + 29 * DAY);
    exchange(a, b);
    expect(trash(a)).toEqual(['X late']);
    a.reopen(START + 31 * DAY);
    a.reopen(START + 61 * DAY - 1);
    expect(trash(a)).toEqual(['X late']);
    a.reopen(START + 61 * DAY);
    expect(trash(a)).toEqual([]);
  });

  it('M01-01c a clock that is ahead takes nothing away from where it is right', () => {
    const { a, b, ids } = devices(['X', 'Y']);
    a.trash(ids.X);
    exchange(a, b);
    b.reopen(START + 365 * DAY);
    expect(trash(b)).toEqual([]);
    b.trash(ids.Y);
    exchange(a, b);
    a.reopen(START + 29 * DAY);
    expect(trash(a)).toEqual(['X', 'Y']);
    a.reopen(START + 30 * DAY);
    expect(trash(a)).toEqual(['Y']);
    // By hand it can go at once.
    must(purge(a, ids.Y));
    expect(trash(a)).toEqual([]);
  });

  it('M01-01c a clock that is behind changes no date, so that the 30 days do not become shorter', () => {
    const { a, b, ids } = devices(['X', 'Y']);
    a.reopen(START + 400 * DAY);
    a.trash(ids.X);
    a.trash(ids.Y);
    exchange(a, b);
    b.write(ids.Y, 'late');
    must(purge(a, ids.X));
    exchange(a, b);
    const before = b.doc.opCount();
    b.reopen(START + DAY);
    expect(b.doc.opCount()).toBe(before);
    exchange(a, b);
    a.reopen(START + 430 * DAY);
    expect(trash(a)).toEqual(['Y late']);
  });

  it('M01-01c a section that another device wrote into before its creation was undone stays as long', () => {
    const { a, b } = devices(['X']);
    const id = a.create('New', top(0));
    exchange(a, b);
    b.write(id, 'more');
    exchange(a, b);
    a.undo();
    expect(trash(a)).toEqual(['New more']);
    a.reopen(START + 5 * DAY);
    a.reopen(START + 35 * DAY - 1);
    expect(trash(a)).toEqual(['New more']);
    a.reopen(START + 35 * DAY);
    expect(trash(a)).toEqual([]);
  });

  it('M01-01c a new section with thoughts of another device in it is missed, an empty one is not', () => {
    const { a, b } = devices([]);
    const [one, two] = [a.create('One', top(0)), a.create('Two', top(1))];
    exchange(a, b);
    addBlock(b, two, 'mine');
    a.undo();
    a.undo();
    exchange(a, b);
    for (const at of [a, b]) expect(trash(at)).toEqual(['Two']);
    // Nor is one whose thoughts are gone again.
    must(b.run(removeBlocks, { blocks: [blockIn(b, two)] }));
    exchange(a, b);
    for (const at of [a, b]) expect(trash(at)).toEqual([]);
    // An empty one is never looked at again.
    a.reopen(START + 90 * DAY);
    expect(dateOf(a, one)).toBeUndefined();
  });
});

describe('emptying the trash', () => {
  it('SKZ-05 takes out what the author saw in it, with all in it, and can be undone', () => {
    const { a, ids } = devices(['X', 'Y', 'Z']);
    a.place(ids.Y, { parent: ids.X, index: 0 });
    a.trash(ids.X);
    a.trash(ids.Z);
    expect(must(purge(a, ids.X))).toEqual([ids.X]);
    expect(trash(a)).toEqual(['Z']);
    expect(a.undo()).toEqual({ kind: 'undone', command: 'outline.emptyTrash' });
    expect(trash(a)).toEqual(['X', 'Z']);
    a.redo();
    expect(trash(a)).toEqual(['Z']);
    expect(must(purge(a, ids.X, ids.Y, SOME))).toEqual([]);
  });

  it('M01-01c leaves what came in after the author had looked', () => {
    const { a, b, ids } = devices(['X', 'Y']);
    a.trash(ids.X);
    a.trash(ids.Y);
    b.write(ids.X, 'late');
    const sections = shownInTrash(a.doc).map(({ id, words }) => ({ id, words }));
    exchange(a, b);
    expect(must(a.run(emptyTrash, { sections }))).toEqual([ids.Y]);
    expect(trash(a)).toEqual(['X late']);
  });

  it('M01-01c also takes out what has no date, or one that is still to come', () => {
    const { a, ids } = devices(['X', 'Y']);
    a.trash(ids.X);
    a.trash(ids.Y);
    nodeOf(a.doc, ids.X).data.delete('deleted');
    const at = '9999-12-31T23:59:59.999Z';
    nodeOf(a.doc, ids.Y).data.set('deleted', { at, words: '' });
    a.commit('sys:foreign');
    expect(must(purge(a, ids.X, ids.Y))).toEqual([ids.X, ids.Y]);
    expect(trash(a)).toEqual([]);
  });

  it('M01-01c leaves alone what another device brings back at the same time, whoever is heard last', () => {
    for (const isFirst of [true, false]) {
      const { a, b, ids } = devices(['X', 'Y']);
      const block = addBlock(a, ids.X, 'thought');
      a.trash(ids.X);
      exchange(a, b);
      // Whichever change is the later one to Loro.
      if (isFirst) for (let index = 0; index < 50; index++) b.write(ids.Y, 'w');
      must(purge(a, ids.X));
      b.place(ids.X, top(0));
      must(b.run(editBlockText, { block, edit: { at: 7, remove: '', insert: 's' } }));
      exchange(a, b);
      for (const at of [a, b]) {
        expect(titles(at.outline.sections)[0]).toBe('X');
        expect(trash(at)).toEqual([]);
      }
    }
  });

  it('M01-01c shows a section that was brought back and deleted again, even if it says the same', () => {
    const { a, b, ids } = devices(['X']);
    a.trash(ids.X);
    exchange(a, b);
    // The clock of this device is ahead.
    a.reopen(START + DAY);
    must(purge(a, ids.X));
    b.time += 1;
    b.place(ids.X, top(0));
    b.trash(ids.X);
    exchange(a, b);
    for (const at of [a, b]) expect(trash(at)).toEqual(['X']);
  });

  it('M01-01c a step that deletes a section again shows it, whoever emptied the trash meanwhile', () => {
    const steps: ((a: Device, x: SectionId, purged: () => void) => void)[] = [
      // Undo and redo of the deletion itself.
      (a, _, purged) => {
        purged();
        a.undo();
        expect(titles(a.outline.sections)).toContain('X');
        a.redo();
      },
      // Undo of bringing it back.
      (a, x, purged) => {
        a.place(x, top(0));
        purged();
        expect(titles(a.outline.sections)).toContain('X');
        a.undo();
      },
    ];
    for (const step of steps) {
      const { a, b, ids } = devices(['X', 'Y']);
      a.trash(ids.X);
      exchange(a, b);
      step(a, ids.X, () => {
        must(purge(b, ids.X));
        exchange(a, b);
      });
      expect(trash(a)).toEqual(['X']);
      exchange(a, b);
      expect(trash(b)).toEqual(['X']);
    }
  });

  it('M01-01c a mark that only a later version understands stays as it is', () => {
    const { a, b, ids } = devices(['X']);
    const mark = { at: 'a day in spring', kept: true };
    nodeOf(b.doc, ids.X).data.set('purged', mark);
    b.commit('sys:foreign');
    exchange(a, b);
    a.reopen();
    expect(stored(a, ids.X).purged).toEqual(mark);
  });

  it('M01-01c a section that undo takes out of one that is gone, and redo puts back, is not gone', () => {
    const { a, b, ids } = devices(['X', 'Y']);
    b.place(ids.Y, { parent: ids.X, index: 0 });
    exchange(a, b);
    a.trash(ids.X);
    must(purge(a, ids.X));
    exchange(a, b);
    b.undo();
    expect(titles(b.outline.sections)).toEqual(['Y']);
    b.redo();
    expect(shape(b.outline.trash)).toEqual(['X', '  Y']);
    expect(trash(b)).toEqual(['X']);
  });

  it('M01-01c shows a section again that another device wrote into, for another 30 days', () => {
    const writes: ((b: Device, x: SectionId, inner: SectionId) => void)[] = [
      (b, x) => {
        b.write(x, 'more');
      },
      (b, _, inner) => {
        b.write(inner, 'more', 'keyStatement');
      },
      (b, _, inner) => {
        addBlock(b, inner, 'more');
      },
      (b, x) => {
        b.create('More', { parent: x, index: 0 });
      },
      // Not only words.
      (b, x) => {
        must(b.run(setSection, { id: x, changes: { numberingOverride: 'Exkurs' } }));
      },
      (b, x) => {
        nodeOf(b.doc, x).data.set('status', 'of a later version');
        b.commit('sys:foreign');
      },
      (b, x) => {
        must(b.run(setBlocks, { blocks: [blockIn(b, x)], changes: { type: 'claim' } }));
      },
      (b, x) => {
        must(b.run(setBlocks, { blocks: [blockIn(b, x)], changes: { checked: true } }));
      },
    ];
    for (const write of writes) {
      const { a, b, ids } = devices(['X', 'Y']);
      a.place(ids.Y, { parent: ids.X, index: 0 });
      addBlock(a, ids.X, 'thought');
      exchange(a, b);
      a.trash(ids.X);
      a.reopen(START + 40 * DAY);
      expect(trash(a)).toEqual([]);
      write(b, ids.X, ids.Y);
      exchange(a, b);
      for (const at of [a, b]) expect(trash(at)[0]).toMatch(/^X/);
      a.reopen(START + 50 * DAY);
      a.reopen(START + 80 * DAY - 1);
      expect(trash(a)).toHaveLength(1);
      a.reopen(START + 80 * DAY);
      expect(trash(a)).toEqual([]);
    }
  });

  it('M01-01c a section that left the trash can still be brought back by undo, whole', () => {
    const { a, ids } = devices(['X', 'Y']);
    a.place(ids.Y, { parent: ids.X, index: 0 });
    a.trash(ids.X);
    must(purge(a, ids.X));
    a.undo();
    a.undo();
    expect(shape(a.outline.sections)).toEqual(['X', '  Y']);
    a.redo();
    a.redo();
    expect(trash(a)).toEqual([]);
  });
});
