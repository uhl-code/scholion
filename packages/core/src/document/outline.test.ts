import { LoroDoc, LoroList, LoroMap, type LoroTreeNode } from 'loro-crdt';
import { afterEach, describe, expect, it } from 'vitest';
import type { Birth, SectionId } from '../schema/section.ts';
import { seededEnvironment } from '../testing/index.ts';
import { Device, exchange, must, twoDevices } from '../testing/outline-script.ts';
import {
  bearSection,
  placeSection,
  repairSection,
  rescueStranded,
  sectionText,
  trashSection,
  writeSection,
} from './outline-changes.ts';
import { briefText, readBrief } from './brief.ts';
import { ensureHiddenNodes } from './outline-nodes.ts';
import { readOutline, type Section, shownInTrash, strandedSections } from './outline.ts';
import { readMeta, writeMeta } from './meta.ts';
import { openProject } from './project.ts';
import { outlineTree } from './trees.ts';

const opened: Device[] = [];
afterEach(() => {
  for (const device of opened.splice(0)) device.free();
});

function devices<Title extends string>(
  titles: readonly Title[],
  seed?: number,
): { a: Device; b: Device; ids: Record<Title, SectionId> } {
  const { a, b, ids } = twoDevices(titles, seed);
  opened.push(a, b);
  const byTitle = titles.map((title, index) => [title, ids[index]] as const);
  return { a, b, ids: Object.fromEntries(byTitle) as Record<Title, SectionId> };
}

/** The titles with two blanks for every level. */
const shape = (sections: readonly Section[]): string[] =>
  sections.map(({ title, level }) => '  '.repeat(level) + title);
const titles = (sections: readonly Section[]): string[] => sections.map(({ title }) => title);
const top = (index: number) => ({ parent: null, index });
const SOME: SectionId = 'sec-00000000';

describe('the outline of a project', () => {
  it('M01-01a a section goes to its place, counted without itself and without the hidden nodes', () => {
    const { a, ids } = devices(['X', 'Y', 'Z']);
    a.place(ids.Z, top(0));
    expect(titles(a.outline.sections)).toEqual(['Z', 'X', 'Y']);
    a.place(ids.Z, top(1));
    expect(titles(a.outline.sections)).toEqual(['X', 'Z', 'Y']);
    a.place(ids.X, { parent: ids.Y, index: 7 });
    a.place(ids.Z, { parent: ids.Y, index: 0 });
    const inside = a.create('New', { parent: ids.Z, index: 0 });
    a.create('Last', top(99));
    expect(shape(a.outline.sections)).toEqual(['Y', '  Z', '    New', '  X', 'Last']);
    expect(a.outline.sections[2]).toMatchObject({
      ...{ id: inside, parent: ids.Z, level: 2, title: 'New', keyStatement: '', deletedAt: null },
      ...{ kind: 'section', status: 'idea', targetWords: null, numberingOverride: null },
      ...{ born: { parent: ids.Z, title: 'New' }, unreadable: [] },
    });
  });

  it('M01-01a what changes nothing writes nothing', () => {
    const { a, ids } = devices(['X', 'Y']);
    a.place(ids.Y, { parent: ids.X, index: 0 });
    const before = a.doc.opCount();
    expect(a.place(ids.Y, { parent: ids.X, index: 3 })).toBe(false);
    expect(a.place(ids.X, top(0))).toBe(false);
    a.setStatus(ids.X, 'idea');
    expect(must(writeSection(a.doc, ids.X, { targetWords: null }))).toBe(false);
    ensureHiddenNodes(a.doc);
    expect(a.doc.opCount()).toBe(before);
  });

  it('M01-01a what a section says about itself is there again after export and reopening', () => {
    const { a, ids } = devices(['X']);
    a.write(ids.X, 'is settled', 'keyStatement');
    writeSection(a.doc, ids.X, { kind: 'appendix', status: 'drafted' });
    writeSection(a.doc, ids.X, { targetWords: 2_500, numberingOverride: 'Exkurs' });
    a.doc.commit();
    const bytes = a.doc.export({ mode: 'snapshot' });
    const again = readOutline(must(openProject(bytes, seededEnvironment(9))));
    expect(again).toEqual(a.outline);
    expect(again.sections[0]).toMatchObject({
      ...{ title: 'X', keyStatement: ' is settled', kind: 'appendix', status: 'drafted' },
      ...{ targetWords: 2_500, numberingOverride: 'Exkurs' },
    });
  });

  it('M01-01a a section that is gone, deleted or inside the one that moves is named, and nothing is written', () => {
    const { a, ids } = devices(['X', 'Y', 'Z']);
    a.place(ids.Y, { parent: ids.X, index: 0 });
    a.trash(ids.Z);
    const before = a.doc.opCount();
    const place = (id: SectionId, parent: SectionId | null) =>
      placeSection(a.doc, id, { parent, index: 0 });
    const failed = (error: unknown) => ({ ok: false, error });
    expect(place(SOME, null)).toEqual(failed({ code: 'no-such-section', id: SOME }));
    expect(place(ids.X, SOME)).toEqual(failed({ code: 'no-such-section', id: SOME }));
    expect(place(ids.X, ids.Y)).toEqual(failed({ code: 'inside-itself' }));
    expect(place(ids.X, ids.X)).toEqual(failed({ code: 'inside-itself' }));
    expect(place(ids.X, ids.Z)).toEqual(failed({ code: 'not-in-outline', id: ids.Z }));
    const { environment } = a;
    expect(trashSection(a.doc, ids.Z, environment)).toEqual(
      failed({ code: 'not-in-outline', id: ids.Z }),
    );
    expect(trashSection(a.doc, SOME, environment).ok).toBe(false);
    expect(writeSection(a.doc, SOME, { status: 'final' }).ok).toBe(false);
    expect(sectionText(a.doc, SOME, 'title').ok).toBe(false);
    expect(a.doc.opCount()).toBe(before);
  });

  it('M01-01a an insertion between two that came from two devices leaves a move of the other device alone', () => {
    // Both put a section at the same place. Without random bytes in the sort key Loro would give
    // them the same one, and move the second again when something comes between them.
    for (const seed of [1, 2, 3, 4]) {
      const { a, b, ids } = devices(['X'], seed);
      const first = a.create('A', { parent: ids.X, index: 0 });
      const second = b.create('B', { parent: ids.X, index: 0 });
      exchange(a, b);
      const order = a.outline.sections.slice(1).map(({ id }) => id);
      expect(order.toSorted()).toEqual([first, second].sort());
      a.create('between', { parent: ids.X, index: 1 });
      b.place(order[1] ?? SOME, top(0));
      exchange(a, b);
      expect(a.outline.sections[0]?.id).toBe(order[1]);
      expect(b.outline).toEqual(a.outline);
    }
  });
});

it('M01-01a undoing the first word in an empty field leaves what another device wrote there', () => {
  const { a, b, ids } = devices(['X']);
  for (const field of ['title', 'keyStatement'] as const) {
    a.write(ids.X, 'mine', field);
    b.write(ids.X, 'theirs', field);
    a.undo();
    exchange(a, b);
    expect(a.outline.sections[0]?.[field]).toMatch(/^X? theirs$/);
  }
  for (const field of ['question', 'thesis', 'scope'] as const) {
    briefText(a.doc, field).insert(0, 'mine');
    a.commit('brief');
    briefText(b.doc, field).insert(0, 'theirs');
    b.commit('brief');
    a.undo();
    exchange(a, b);
    expect(readBrief(a.doc).value[field]).toBe('theirs');
  }
});

describe('deleting a section (invariant 6)', () => {
  const AT = '2027-01-02T09:00:00.000Z';

  it('M01-01a moves it into the trash with what is in it, and dates that; restoring takes the date away', () => {
    const { a, ids } = devices(['X', 'Y']);
    a.place(ids.Y, { parent: ids.X, index: 0 });
    a.trash(ids.X);
    const { sections, trash } = a.outline;
    expect(sections).toEqual([]);
    expect(shape(trash)).toEqual(['X', '  Y']);
    expect(trash.map(({ deletedAt }) => deletedAt)).toEqual([AT, null]);
    expect(titles(shownInTrash(a.outline))).toEqual(['X']);
    a.place(ids.X, top(0));
    expect(shape(a.outline.sections)).toEqual(['X', '  Y']);
    expect(nodeOf(a.doc, ids.X).data.get('deletedAt')).toBeUndefined();
  });

  it('M01-01a a move on another device can win over it: the date then means nothing', () => {
    const outcomes = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { a, b, ids } = devices(['X', 'Y'], seed);
      a.trash(ids.X);
      b.place(ids.X, { parent: ids.Y, index: 0 });
      exchange(a, b);
      expect(b.outline).toEqual(a.outline);
      const all = [...a.outline.sections, ...a.outline.trash];
      const { node, deletedAt } = all.find(({ id }) => id === ids.X) ?? { deletedAt: 'gone' };
      const stored = node && outlineTree(a.doc).getNodeByID(node)?.data.get('deletedAt');
      expect(stored).toBe(AT);
      outcomes.add(a.outline.trash.length === 1 ? `deleted ${String(deletedAt)}` : 'moved');
      if (a.outline.trash.length === 0) expect(deletedAt).toBeNull();
    }
    // Loro decides by the peer, so both happen.
    expect([...outcomes].sort()).toEqual([`deleted ${AT}`, 'moved']);
  });

  it('M01-01a what lies in the trash without a date is deleted all the same', () => {
    const { a, ids } = devices(['X']);
    a.trash(ids.X);
    nodeOf(a.doc, ids.X).data.delete('deletedAt');
    expect(shownInTrash(a.outline)).toMatchObject([{ id: ids.X, deletedAt: null }]);
    nodeOf(a.doc, ids.X).data.set('deletedAt', 'yesterday');
    expect(shownInTrash(a.outline)).toMatchObject([{ deletedAt: null, unreadable: ['deletedAt'] }]);
  });
});

describe('sections whose creation was undone (invariant 6)', () => {
  it('M01-01a undoing takes back the place alone, and redo gives it again', () => {
    const { a, ids } = devices(['X']);
    const id = a.create('New', { parent: ids.X, index: 0 });
    a.undo();
    expect(shape(a.outline.sections)).toEqual(['X']);
    expect(a.outline.withdrawn).toMatchObject([{ id, title: 'New', level: 0 }]);
    // Nobody misses it.
    expect(shownInTrash(a.outline)).toEqual([]);
    a.redo();
    expect(shape(a.outline.sections)).toEqual(['X', '  New']);
  });

  it.each([
    [
      'a word in the title',
      (b: Device, id: SectionId) => {
        b.write(id, 'word');
      },
    ],
    [
      'a key statement',
      (b: Device, id: SectionId) => {
        b.write(id, 'word', 'keyStatement');
      },
    ],
    [
      'a status',
      (b: Device, id: SectionId) => {
        b.setStatus(id, 'drafted');
      },
    ],
    [
      'a target',
      (b: Device, id: SectionId) => {
        writeSection(b.doc, id, { targetWords: 100 });
      },
    ],
    [
      'something unknown',
      (b: Device, id: SectionId) => {
        nodeOf(b.doc, id).data.set('status', 'x');
      },
    ],
  ])('M01-01a the trash shows one that got %s from another device', (_, write) => {
    const { a, b } = devices([]);
    const id = a.create('New', top(0));
    exchange(a, b);
    write(b, id);
    b.commit('write');
    a.undo();
    expect(shownInTrash(a.outline)).toEqual([]);
    exchange(a, b);
    expect(shownInTrash(a.outline).map((section) => section.id)).toEqual([id]);
    expect(shownInTrash(b.outline)).toEqual(shownInTrash(a.outline));
  });

  it('M01-01a what another device put into one goes to where that one was born', () => {
    const { a, b, ids } = devices(['X', 'Y']);
    const outer = a.create('Outer', { parent: ids.X, index: 0 });
    const inner = a.create('Inner', { parent: outer, index: 0 });
    exchange(a, b);
    b.create('Kept', { parent: inner, index: 0 });
    b.place(ids.Y, { parent: inner, index: 1 });
    exchange(a, b);
    a.undo();
    a.undo();
    // Born in Inner, which was born in Outer, which was born in X.
    expect(shape(a.outline.sections)).toEqual(['X', '  Kept', '  Y']);
    expect(titles(a.outline.withdrawn).sort()).toEqual(['Inner', 'Outer']);
    exchange(a, b);
    expect(b.outline).toEqual(a.outline);
  });

  it('M01-01a births that were forged or are missing lead to the top, never in a circle', () => {
    const { a, ids } = devices(['X', 'Y', 'Z', 'Kept', 'Too']);
    const nursery = readMeta(a.doc).value.nurseryRootId;
    if (nursery === null) throw new Error('no nursery');
    const born: [SectionId, Birth | string][] = [
      [ids.X, { parent: ids.Y, title: 'X' }],
      [ids.Y, { parent: ids.X, title: 'Y' }],
      [ids.Z, 'nowhere'],
    ];
    for (const [id, birth] of born) {
      nodeOf(a.doc, id).data.set('born', birth);
      outlineTree(a.doc).move(nodeOf(a.doc, id).id, nursery);
    }
    outlineTree(a.doc).move(nodeOf(a.doc, ids.Kept).id, nodeOf(a.doc, ids.X).id);
    outlineTree(a.doc).move(nodeOf(a.doc, ids.Too).id, nodeOf(a.doc, ids.Z).id);
    expect(strandedSections(a.outline)).toEqual([
      { section: ids.Kept, from: ids.X, to: null },
      { section: ids.Too, from: ids.Z, to: null },
    ]);
    rescueStranded(a.doc);
    expect(shape(a.outline.sections)).toEqual(['Kept', 'Too']);
    // Without a birth nobody knows what it held, so the trash shows it.
    expect(shownInTrash(a.outline).map(({ id }) => id)).toEqual([ids.Z]);
  });
});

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
        for (const at of [a, b]) expect(at.outline.sections[0]?.title).toBe(' theirs');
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
      ...{ id: ids.X, kind: 'section', status: 'idea', targetWords: null, title: '', born: null },
      ...{ keyStatement: '', numberingOverride: null },
    });
    expect(section?.unreadable.toSorted()).toEqual([
      'born',
      'keyStatement',
      'kind',
      'numberingOverride',
      'status',
      'targetWords',
      'title',
    ]);
    expect(other?.unreadable).toEqual([]);
    // Writing brings back the words that were covered.
    a.write(ids.X, 'written');
    expect(a.outline.sections[0]).toMatchObject({ title: 'X written' });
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
    const deleted = (): SectionId[] => shownInTrash(a.outline).map(({ id }) => id);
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

function nodeOf(doc: LoroDoc, id: SectionId): LoroTreeNode {
  const { sections, trash, withdrawn } = readOutline(doc);
  const section = [...sections, ...trash, ...withdrawn].find((at) => at.id === id);
  const found = section && outlineTree(doc).getNodeByID(section.node);
  if (found === undefined) throw new Error(`no ${id}`);
  return found;
}
