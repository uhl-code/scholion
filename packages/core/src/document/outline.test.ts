import { LoroDoc, LoroList, LoroMap, type LoroTreeNode } from 'loro-crdt';
import { afterEach, describe, expect, it } from 'vitest';
import type { SectionId } from '../schema/section.ts';
import { exchange, must } from '../testing/outline-script.ts';
import { devices, freeDevices, nodeOf, shape, SOME, titles, top } from '../testing/outlines.ts';
import { bearSection, repairSection, sectionText } from './outline-changes.ts';
import { strandedSections } from './outline.ts';
import { shownInTrash, trashSection } from './trash.ts';
import { readMeta, writeMeta } from './meta.ts';
import { outlineTree } from './trees.ts';

afterEach(freeDevices);

describe('what other devices and programs left in the outline', () => {
  const node = (
    doc: LoroDoc,
    data: Record<string, unknown>,
    parent?: LoroTreeNode,
  ): LoroTreeNode => {
    const made = outlineTree(doc).createNode(parent?.id);
    for (const [key, value] of Object.entries(data)) made.data.set(key, value as string);
    return made;
  };

  it('M01-01a an ID that is missing, wrong or taken has a stand-in, the same on every device, and the oldest keeps its own', () => {
    const { a, b, ids } = devices(['X']);
    node(a.doc, { id: ids.X, status: 'final' });
    node(a.doc, { id: 'src-00000000' });
    node(a.doc, {});
    // The copy stands in front of what it was copied from.
    outlineTree(a.doc).move(node(a.doc, { id: ids.X }).id, undefined, 0);
    a.commit('foreign');
    b.receive(a);
    const found = a.outline.sections.map(({ id }) => id);
    expect(new Set(found).size).toBe(5);
    for (const id of found) expect(id).toMatch(/^sec-[0-9a-hjkmnp-tv-z]{8}$/);
    expect(a.outline.sections.find(({ id }) => id === ids.X)?.title).toBe('X');
    expect(b.outline).toEqual(a.outline);

    // It is stored before the author's next change, whatever that is, and undoing that keeps it.
    const [first = SOME, , third = SOME, fourth = SOME, fifth = SOME] = found;
    a.place(first, top(9));
    a.write(third, 'word');
    a.setStatus(fourth, 'drafted');
    a.trash(fifth);
    for (const undone of [false, true]) {
      for (const id of [first, third, fourth, fifth])
        expect(nodeOf(a.doc, id).data.get('id')).toBe(id);
      if (!undone) for (let time = 0; time < 4; time++) a.undo();
    }
    const all = [...a.outline.sections, ...a.outline.trash].map(({ id }) => id);
    expect(all.toSorted()).toEqual(found.toSorted());
  });

  it('M01-01a of two sections made at the same time with the same ID, every device keeps the same one', () => {
    for (const seed of [1, 2, 3, 4]) {
      const { a, b } = devices([], seed);
      for (const at of [a, b]) {
        node(at.doc, { id: SOME, status: 'final' });
        at.commit('foreign');
      }
      exchange(a, b);
      const [first, second] = a.outline.sections;
      expect([first?.id, second?.id].filter((id) => id === SOME)).toHaveLength(1);
      expect(b.outline).toEqual(a.outline);
      // Neither began later, so the lower peer has it, wherever it stands.
      const { node: owner } = a.outline.sections.find(({ id }) => id === SOME) ?? {};
      const [low, high] = [a.doc.peerId, b.doc.peerId].sort((x, y) => (x < y ? -1 : 1));
      expect([low, high].map((peer) => owner?.endsWith(`@${String(peer)}`))).toEqual([true, false]);
    }
  });

  it('M01-01a the oldest section counts by its own birth, not by the change it came in', () => {
    const { a, b } = devices([]);
    // `b` makes one while `a` makes two: one before it and one long after, all in the same change,
    // and a third in a change that stands in front of them.
    for (const [before, after, oldest] of [
      [1, 40, 'a'],
      [40, 1, 'b'],
    ] as const) {
      exchange(a, b);
      const id: SectionId = before === 1 ? 'sec-00000001' : 'sec-00000002';
      const fill = (at: typeof a, count: number): void => {
        for (let time = 0; time < count; time++) at.doc.getMap('meta').set('x', time);
      };
      fill(a, before);
      node(a.doc, { id, targetWords: 1 });
      fill(a, after);
      a.commit('foreign');
      fill(b, 20);
      node(b.doc, { id, targetWords: 2 });
      fill(b, 60);
      b.commit('foreign');
      exchange(a, b);
      outlineTree(a.doc).move(node(a.doc, { id, targetWords: 3 }).id, undefined, 0);
      a.commit('foreign');
      exchange(a, b);
      for (const at of [a, b]) {
        const keeps = at.outline.sections.find((section) => section.id === id);
        expect(keeps?.targetWords).toBe(oldest === 'a' ? 1 : 2);
      }
    }
  });

  it('M01-01a undoing the first word in a field that was missing or covered leaves what another device wrote there', () => {
    for (const title of [undefined, 'plain']) {
      for (const isSeen of [false, true]) {
        const { a, b } = devices([]);
        node(a.doc, { id: SOME, ...(title === undefined ? {} : { title }) });
        a.commit('foreign');
        exchange(a, b);
        a.write(SOME, 'mine');
        exchange(a, b);
        b.write(SOME, 'theirs');
        if (isSeen) exchange(a, b);
        a.undo();
        exchange(a, b);
        for (const at of [a, b]) {
          expect(at.outline.sections[0]?.title).toBe(`${title ?? ''} theirs`);
        }
      }
    }
  });

  it('M01-01a a title too long for the record of its birth is refused before anything is written', () => {
    const { a, ids } = devices(['X']);
    const before = a.doc.opCount();
    const birth = { parent: null, title: 'x'.repeat(10_001) };
    expect(() => bearSection(a.doc, birth, a.environment)).toThrow();
    expect(a.doc.opCount()).toBe(before);
    nodeOf(a.doc, ids.X).data.set('born', birth);
    expect(a.outline.sections[0]).toMatchObject({ born: null, unreadable: ['born'] });
    expect(repairSection(a.doc, SOME)).toMatchObject({ ok: false });
  });

  it('M01-01a a thousand sections in a withdrawn one are back in the outline in their order', () => {
    const { a, b } = devices([]);
    const outer = a.create('Outer', top(0));
    exchange(a, b);
    const parent = nodeOf(b.doc, outer);
    for (let index = 0; index < 1_000; index++) node(b.doc, { targetWords: index + 1 }, parent);
    b.commit('foreign');
    exchange(a, b);
    a.undo();
    expect(a.outline.withdrawn).toHaveLength(1);
    const found = a.outline.sections.map(({ targetWords }) => targetWords);
    expect(found).toEqual(Array.from({ length: 1_000 }, (_, index) => index + 1));
  });

  it('M01-01a a field with something else has its default and is named, and the others are read', () => {
    const { a, ids } = devices(['X', 'Y']);
    const { data } = nodeOf(a.doc, ids.X);
    data.set('kind', 'chapter');
    data.set('status', 7);
    data.set('targetWords', -1);
    data.set('title', 'plain');
    data.setContainer('keyStatement', new LoroMap());
    data.setContainer('numberingOverride', new LoroList());
    data.set('born', { parent: 'sec-1', title: 'X' });
    const [section, other] = a.outline.sections;
    expect(section).toMatchObject({
      ...{
        id: ids.X,
        kind: 'section',
        status: 'idea',
        targetWords: null,
        title: 'plain',
        born: null,
      },
      ...{ keyStatement: '', numberingOverride: null },
    });
    expect(section?.unreadable.toSorted()).toEqual([
      'born',
      'keyStatement',
      'kind',
      'numberingOverride',
      'status',
      'targetWords',
    ]);
    expect(other?.unreadable).toEqual([]);
    // Writing brings back the words that were covered, and never takes the place of something else.
    a.write(ids.X, 'written');
    expect(a.outline.sections[0]).toMatchObject({ title: 'plain writtenX' });
    expect(sectionText(a.doc, ids.X, 'keyStatement')).toEqual({
      ...{ ok: false, error: { code: 'locked', id: ids.X } },
    });
    expect(a.outline.sections[0]?.unreadable).toContain('keyStatement');
  });

  it('M01-01a a trash or nursery that is missing, doubled or misplaced costs no section', () => {
    const { a, ids } = devices(['X', 'Y', 'Z']);
    const { trashRootId, nurseryRootId } = readMeta(a.doc).value;
    const tree = outlineTree(a.doc);
    if (trashRootId === null || nurseryRootId === null) throw new Error('no hidden nodes');
    // A second trash, as when two devices repair at the same time, and the first one inside X.
    node(a.doc, { id: SOME }, node(a.doc, { kind: 'trash' }));
    tree.move(trashRootId, nodeOf(a.doc, ids.X).id);
    tree.delete(nurseryRootId);
    must(trashSection(a.doc, ids.Z, a.environment));
    expect(titles(a.outline.sections)).toEqual(['X', 'Y']);
    const deleted = (): SectionId[] => shownInTrash(a.doc).map(({ id }) => id);
    expect(deleted().sort()).toEqual([SOME, ids.Z].sort());

    // Repaired before the next deletion, which goes to the trash that `meta` names.
    writeMeta(a.doc, { nurseryRootId: null });
    a.trash(ids.X);
    expect(tree.getNodeByID(trashRootId)?.parent()).toBeUndefined();
    expect(nodeOf(a.doc, ids.X).parent()?.id).toBe(trashRootId);
    expect(tree.roots().map(({ id }) => id)).not.toEqual(expect.arrayContaining([nurseryRootId]));
    expect(deleted().sort()).toEqual([SOME, ids.X, ids.Z].sort());
    const id = bearSection(a.doc, { parent: null, title: 'New' }, a.environment);
    expect(a.outline.withdrawn.map((section) => section.id)).toEqual([id]);
    expect(titles(a.outline.sections)).toEqual(['Y']);
  });

  it('M01-01a a node with words is a section, even if it says it is the trash', () => {
    const { a, ids } = devices(['X']);
    for (const field of ['title', 'keyStatement']) {
      const forged = node(a.doc, { kind: 'trash', [field]: 'hidden words' });
      node(a.doc, { id: SOME, title: 'Inner' }, forged);
      expect(a.outline.trash).toEqual([]);
      expect(a.outline.sections).toHaveLength(3);
      outlineTree(a.doc).delete(forged.id);
    }
    a.trash(ids.X);
    expect(a.outline.trash.map(({ id }) => id)).toEqual([ids.X]);
  });

  it('M01-01a however long a chain of forged births is, each section in it is looked at once', () => {
    const { a } = devices(['X']);
    const [section] = a.outline.sections;
    if (section === undefined) throw new Error('no section');
    const name = (index: number): SectionId => `sec-${String(index).padStart(8, '0')}`;
    // Looking up the whole chain for each of them takes more than a minute.
    const withdrawn = Array.from({ length: 50_000 }, (_, index) => [
      { ...section, id: name(2 * index), born: { parent: name(2 * index + 2), title: '' } },
      { ...section, id: name(2 * index + 1), parent: name(2 * index), level: 1 },
    ]).flat();
    const stranded = strandedSections({ sections: [], trash: [], withdrawn });
    expect(stranded).toHaveLength(50_000);
    expect(stranded.every(({ to }) => to === null)).toBe(true);
  });

  it('M01-01a neither a section that says it is the trash nor a root that `meta` takes for it is hidden', () => {
    const { a, ids } = devices(['X', 'Y']);
    a.place(ids.Y, { parent: ids.X, index: 0 });
    nodeOf(a.doc, ids.X).data.set('kind', 'trash');
    writeMeta(a.doc, { trashRootId: nodeOf(a.doc, ids.X).id });
    expect(shape(a.outline.sections)).toEqual(['X', '  Y']);
    a.trash(ids.X);
    expect(shape(a.outline.trash)).toEqual(['X', '  Y']);
  });

  it('M01-01a five thousand levels of sections are read like a few', () => {
    const { a } = devices([]);
    let parent = node(a.doc, {});
    for (let level = 1; level < 5_000; level++) parent = node(a.doc, {}, parent);
    a.commit('deep');
    expect(a.outline.sections.at(-1)?.level).toBe(4_999);
  });
});
