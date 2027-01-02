import { LoroMap } from 'loro-crdt';
import { afterEach, describe, expect, it } from 'vitest';
import { openProject } from '../document/project.ts';
import { readOutline } from '../document/outline.ts';
import { outlineTree } from '../document/trees.ts';
import { seededEnvironment } from '../testing/environment.ts';
import type { SectionId } from '../schema/section.ts';
import { type Device, exchange, must } from '../testing/outline-script.ts';
import { devices, freeDevices, nodeOf, shape, SOME, titles } from '../testing/outlines.ts';
import { CommandLayer } from './command-layer.ts';
import {
  createSection,
  deleteSection,
  editSectionText,
  moveSection,
  restoreSection,
  setSection,
} from './outline.ts';

afterEach(freeDevices);

const failed = (error: object) => ({ ok: false, error });
/** Runs what must be refused, and looks whether anything was written. */
function refused(at: Device, run: () => unknown): unknown {
  const before = at.doc.opCount();
  const result = run();
  expect(at.doc.opCount()).toBe(before);
  return result;
}
const end = { parent: null, index: null };

describe('commands for sections', () => {
  it('SKZ-05 a section is made at its place, as one step', () => {
    const { a, ids } = devices(['X', 'Y']);
    const made = must(a.run(createSection, { title: 'Z', place: end }));
    must(a.run(createSection, { title: 'inner', place: { parent: ids.X, index: 0 } }));
    expect(shape(a.outline.sections)).toEqual(['X', '  inner', 'Y', 'Z']);
    expect(a.undo()).toEqual({ kind: 'undone', command: 'outline.createSection' });
    a.undo();
    expect(shape(a.outline.sections)).toEqual(['X', 'Y']);
    a.redo();
    expect(a.outline.sections.at(-1)?.id).toBe(made);
  });

  it('M01-02a nothing is born for a place that is not there any more', () => {
    const { a, ids } = devices(['X', 'Y']);
    a.trash(ids.X);
    const create = (parent: typeof ids.X) =>
      refused(a, () => a.run(createSection, { title: 'Z', place: { parent, index: 0 } }));
    expect(create(ids.X)).toEqual(failed({ code: 'not-in-outline', id: ids.X }));
    expect(create(SOME)).toEqual(failed({ code: 'no-such-section', id: SOME }));
    expect(a.outline.withdrawn).toEqual([]);
  });

  it('M01-02a one that another device has deleted is not brought back by moving it', () => {
    const { a, b, ids } = devices(['X', 'Y']);
    b.trash(ids.X);
    exchange(a, b);
    const place = { parent: ids.Y, index: 0 };
    expect(refused(a, () => a.run(moveSection, { id: ids.X, place }))).toEqual(
      failed({ code: 'not-in-outline', id: ids.X }),
    );
    expect(refused(a, () => a.run(deleteSection, { id: ids.X }))).toEqual(
      failed({ code: 'not-in-outline', id: ids.X }),
    );
    expect(must(a.run(restoreSection, { id: ids.X, place }))).toBe(true);
    expect(shape(a.outline.sections)).toEqual(['Y', '  X']);
    // And one that is back already stays where it is.
    expect(must(a.run(restoreSection, { id: ids.X, place: end }))).toBe(false);
    expect(a.undo()).toEqual({ kind: 'undone', command: 'outline.restoreSection' });
    expect(titles(a.outline.trash)).toEqual(['X']);
    for (const command of [moveSection, restoreSection] as const) {
      const into = { parent: ids.Y, index: 0 };
      expect(
        refused(a, () =>
          a.run<unknown, unknown, unknown, never>(command as never, { id: ids.Y, place: into }),
        ),
      ).toEqual(failed({ code: 'inside-itself' }));
    }
  });

  it('M01-02a writing in the title goes on as one step, and is refused where it says something else', () => {
    const { a, ids } = devices(['X']);
    const type = (at: number, insert: string, remove = '', id = ids.X) =>
      a.layer.run(
        editSectionText,
        { id, field: 'title', edit: { at, remove, insert } },
        { typing: {} },
      );
    must(type(1, 'y'));
    must(type(2, 'z'));
    expect(titles(a.outline.sections)).toEqual(['Xyz']);
    // Nor is a section repaired for an edit that is refused.
    const broken = outlineTree(a.doc).createNode();
    broken.data.set('title', 'plain');
    const other = outlineTree(a.doc).createNode();
    other.data.setContainer('title', new LoroMap());
    a.commit('sys:foreign');
    const [, plain, locked] = a.outline.sections;
    if (plain === undefined || locked === undefined) throw new Error('not shown');
    expect(refused(a, () => type(0, 'c', 'b'))).toEqual(failed({ code: 'outdated' }));
    expect(refused(a, () => type(0, 'c', 'b', plain.id))).toEqual(failed({ code: 'outdated' }));
    expect(refused(a, () => type(0, 'c', '', locked.id))).toEqual(
      failed({ code: 'locked', id: locked.id }),
    );
    expect(a.undo()).toEqual({ kind: 'undone', command: 'outline.editText' });
    expect(titles(a.outline.sections)).toEqual(['X', 'plain', '']);
    must(type(5, '!', '', plain.id));
    expect(titles(a.outline.sections)).toEqual(['X', 'plain!', '']);
  });

  it('M01-02a what a section says about itself is checked, and can be taken back', () => {
    const { a, ids } = devices(['X']);
    const set = (changes: object) => a.run(setSection, { id: ids.X, changes });
    expect(must(set({ kind: 'appendix', targetWords: 500, numberingOverride: 'Exkurs' }))).toBe(
      true,
    );
    expect(must(set({ targetWords: null, status: 'idea' }))).toBe(true);
    expect(a.outline.sections[0]).toMatchObject({
      ...{ kind: 'appendix', targetWords: null, numberingOverride: 'Exkurs' },
    });
    expect(must(set({ targetWords: null }))).toBe(false);
    for (const changes of [{ kind: 'chapter' }, { targetWords: -1 }, { title: 'x' }]) {
      expect(refused(a, () => set(changes))).toMatchObject({
        error: { code: 'invalid-arguments' },
      });
    }
  });

  it('M01-02a nothing is repaired in a section that is deleted already', () => {
    const { a, ids } = devices(['X']);
    a.trash(ids.X);
    nodeOf(a.doc, ids.X).data.delete('keyStatement');
    a.commit('sys:foreign');
    expect(refused(a, () => a.run(deleteSection, { id: ids.X }))).toEqual(
      failed({ code: 'not-in-outline', id: ids.X }),
    );
  });

  it('M01-02a no section stays in one whose creation was undone, whoever undoes it', () => {
    const { a, b } = devices(['X']);
    const into = (parent: SectionId) => ({ parent, index: 0 });
    const outer = a.create('Outer', { parent: null, index: 0 });
    exchange(a, b);
    b.create('Inner', into(outer));
    // The update comes after the undo …
    a.undo();
    a.receive(b);
    expect(titles(a.outline.sections).sort()).toEqual(['Inner', 'X']);
    // … or before it.
    a.redo();
    expect(titles(a.outline.sections)).toContain('Outer');
    a.place(a.outline.sections.find(({ title }) => title === 'Inner')?.id ?? SOME, into(outer));
    b.receive(a);
    b.create('Other', into(outer));
    a.receive(b);
    a.undo();
    a.undo();
    expect(titles(a.outline.sections).sort()).toEqual(['Inner', 'Other', 'X']);
  });

  it('M01-02a nor does redo put one there', () => {
    const { a, b, ids } = devices(['X']);
    const outer = b.create('Outer', { parent: null, index: 0 });
    a.receive(b);
    a.place(ids.X, { parent: outer, index: 0 });
    a.undo();
    b.undo();
    a.receive(b);
    expect(a.redo().kind).toBe('redone');
    expect(shape(a.outline.sections)).toEqual(['X']);
  });

  it('M01-02a a section in one whose creation was undone is in the outline once the project opens', () => {
    const { a, b } = devices([]);
    const outer = a.create('Outer', { parent: null, index: 0 });
    exchange(a, b);
    a.undo();
    // Another program puts one there, and nobody has run a command since.
    const inner = outlineTree(a.doc).createNode(nodeOf(a.doc, outer).id);
    inner.data.set('title', 'inner');
    a.commit('foreign');
    expect(titles(a.outline.sections)).toEqual([]);
    const doc = must(openProject(a.doc.export({ mode: 'snapshot' }), seededEnvironment(9)));
    const layer = new CommandLayer(doc, seededEnvironment(9));
    expect(titles(readOutline(doc).sections)).toEqual(['inner']);
    expect(layer.canUndo).toBe(false);
    layer.free();
    doc.free();
  });
});
