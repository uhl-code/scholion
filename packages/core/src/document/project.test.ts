import { LoroDoc, LoroList, LoroMap, LoroText } from 'loro-crdt';
import { describe, expect, it, vi } from 'vitest';
import type { Result } from '../result.ts';
import { must } from '../testing/outline-script.ts';
import { seededEnvironment } from '../testing/index.ts';
import { withStateByte, withStateOf, withUpdateByte } from '../testing/forged.ts';
import { trap } from '../testing/quiet-loro.ts';
import { MARKS } from './marks.ts';
import { addPacks, readMeta, writeMeta } from './meta.ts';
import { briefText, readBrief, writeBrief } from './brief.ts';
import { readOutline } from './outline.ts';
import { createProject, openProject, ProjectLoader, versionsIn } from './project.ts';

const NEW = { title: 'Hausarbeit Strafrecht BT', contentLang: 'de-DE', packIds: ['law-de'] };
/** The brief of a new project, as it is stored. */
const EMPTY = { question: '', thesis: '', scope: '' };
const START = Date.UTC(2027, 0, 2, 9, 30);

const project = (seed = 1): LoroDoc => createProject(NEW, seededEnvironment(seed, START));

function opened(bytes: Uint8Array, seed = 2): LoroDoc {
  const result = openProject(bytes, seededEnvironment(seed));
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

function sync(...docs: readonly [LoroDoc, LoroDoc]): void {
  const [a, b] = docs;
  a.import(b.export({ mode: 'update' }));
  b.import(a.export({ mode: 'update' }));
}

describe('the document of a project', () => {
  it('M01-01 a new project says what it is, and its brief is empty', () => {
    const doc = project();
    expect(readMeta(doc)).toEqual({
      value: {
        formatVersion: 1,
        projectId: expect.stringMatching(/^prj-[0-9a-hjkmnp-tv-z]{8}$/) as string,
        title: 'Hausarbeit Strafrecht BT',
        createdAt: '2027-01-02T09:30:00.000Z',
        contentLang: 'de-DE',
        packIds: ['law-de'],
        trashRootId: expect.stringMatching(/^\d+@\d+$/) as string,
        nurseryRootId: expect.stringMatching(/^\d+@\d+$/) as string,
        unsortedRootId: expect.any(String) as string,
      },
      unreadable: [],
    });
    expect(readBrief(doc)).toEqual({
      value: {
        question: '',
        thesis: '',
        scope: '',
        audience: null,
        deadline: null,
        wordLimit: null,
        wordLimitCountsFootnotes: true,
        pageLimit: null,
        citationStyleId: null,
        templateId: null,
        numberingScheme: null,
      },
      unreadable: [],
    });
  });

  it('SKZ-06 what was written into the brief is there again after export and reopening', () => {
    const doc = project();
    must(briefText(doc, 'question')).insert(0, 'Ist die Einwilligung wirksam?');
    must(briefText(doc, 'thesis')).insert(0, 'Nein: § 228 StGB steht ihr entgegen. 𝑥 😀');
    writeBrief(doc, { audience: 'Korrektor', deadline: '2027-03-15', pageLimit: 20 });
    writeBrief(doc, { wordLimitCountsFootnotes: false, numberingScheme: 'law-de', wordLimit: 9 });
    writeBrief(doc, { wordLimit: null });
    writeMeta(doc, { title: 'Einwilligung' });
    doc.commit();
    const [meta, brief] = [readMeta(doc), readBrief(doc)];
    expect(brief.value).toMatchObject({
      question: 'Ist die Einwilligung wirksam?',
      thesis: 'Nein: § 228 StGB steht ihr entgegen. 𝑥 😀',
      audience: 'Korrektor',
      deadline: '2027-03-15',
      pageLimit: 20,
      wordLimit: null,
      wordLimitCountsFootnotes: false,
      numberingScheme: 'law-de',
    });
    for (const mode of ['snapshot', 'update'] as const) {
      const again = opened(doc.export({ mode }));
      expect(readMeta(again)).toEqual(meta);
      expect(readBrief(again)).toEqual(brief);
      expect(meta.value.title).toBe('Einwilligung');
    }
  });

  it('M01-01 the same randomness and time give the same bytes, every session a peer of its own', () => {
    expect(project(5).export({ mode: 'update' })).toEqual(project(5).export({ mode: 'update' }));
    const doc = project(1);
    const sessions = [
      doc,
      ...[2, 3, 4].map((seed) => opened(doc.export({ mode: 'snapshot' }), seed)),
    ];
    expect(new Set(sessions.map(({ peerIdStr }) => peerIdStr)).size).toBe(4);
  });

  it('M01-01 Loro takes the highest peer that randomness can give', () => {
    const environment = {
      randomBytes: (length: number) => new Uint8Array(length).fill(255),
      now: () => START,
    };
    expect(createProject(NEW, environment).peerId).toBe(2n ** 63n - 1n);
  });

  it('M01-01 two devices that fill the same empty field at the same time keep both texts', () => {
    const a = project();
    const b = opened(a.export({ mode: 'snapshot' }));
    must(briefText(a, 'question')).insert(0, 'Erste Frage?');
    a.commit();
    must(briefText(b, 'question')).insert(0, 'Zweite Frage?');
    b.commit();
    sync(a, b);
    const { question } = readBrief(a).value;
    expect(question).toContain('Erste Frage?');
    expect(question).toContain('Zweite Frage?');
    expect(readBrief(b).value.question).toBe(question);
  });

  it('M01-01 two devices that switch on packs at the same time keep each of them once', () => {
    const a = createProject({ title: '', contentLang: 'en' }, seededEnvironment(1));
    const b = opened(a.export({ mode: 'snapshot' }));
    addPacks(a, ['law-de', 'humanities']);
    a.commit();
    addPacks(b, ['law-de', 'natural-sciences', 'natural-sciences']);
    b.commit();
    sync(a, b);
    const { value, unreadable } = readMeta(a);
    expect(value.packIds.toSorted()).toEqual(['humanities', 'law-de', 'natural-sciences']);
    expect(unreadable).toEqual([]);
    expect(readMeta(b)).toEqual({ value, unreadable });
    const before = a.opCount();
    addPacks(a, ['humanities']);
    a.commit();
    expect(a.opCount()).toBe(before);
  });

  it('M01-01 writing what is already there changes nothing', () => {
    const doc = project();
    writeBrief(doc, { audience: 'Seminar' });
    doc.commit();
    const before = doc.opCount();
    writeBrief(doc, { audience: 'Seminar', deadline: null, wordLimit: null });
    writeMeta(doc, { title: NEW.title });
    doc.commit();
    expect(doc.opCount()).toBe(before);
  });

  it('M01-01 a value outside its form is never written', () => {
    const doc = project();
    // Nor are the right ones beside it.
    expect(() => {
      writeBrief(doc, { audience: 'Seminar', deadline: '2027-02-30' });
    }).toThrow();
    expect(() => {
      writeBrief(doc, { audience: 'x'.repeat(10_001) });
    }).toThrow();
    expect(() => {
      writeBrief(doc, { citationStyleId: '../../secret' });
    }).toThrow();
    expect(() => createProject({ ...NEW, contentLang: 'de_DE' }, seededEnvironment(1))).toThrow();
    expect(doc.getMap('brief').toJSON()).toEqual(EMPTY);
  });

  it('M01-01 formatting and the language go on with what is typed at their end, links and the marks of lines and atoms do not', () => {
    const growing = ['bold', 'italic', 'underline', 'strike', 'code', 'highlight', 'sub', 'sup'];
    growing.push('smallCaps', 'lang');
    // One that a newer version brings stays where it is.
    for (const name of [...Object.keys(MARKS), 'line:0001-a', 'atom:0002-a', 'newer']) {
      const text = must(briefText(project(), 'question'));
      text.insert(0, 'Wer haftet?');
      text.mark({ start: 0, end: 3 }, name, true);
      text.insert(3, 'x');
      const marked = text.toDelta().find(({ attributes }) => attributes?.[name] === true)?.insert;
      expect([name, marked]).toEqual([name, growing.includes(name) ? 'Werx' : 'Wer']);
    }
  });

  it('M01-01 what the author empties is taken out', () => {
    const doc = project();
    writeBrief(doc, { audience: 'Seminar', wordLimit: 100 });
    writeBrief(doc, { audience: '', wordLimit: null });
    writeMeta(doc, { title: '' });
    expect(doc.getMap('brief').toJSON()).toEqual(EMPTY);
    expect(doc.getMap('meta').get('title')).toBeUndefined();
    expect(readBrief(doc).value.audience).toBeNull();
    expect(readMeta(doc).value.title).toBe('');
  });

  it('M01-01 no more packs are switched on than are read', () => {
    const doc = project();
    const many = Array.from({ length: 49 }, (_, index) => `pack-${String(index)}`);
    addPacks(doc, many);
    expect(readMeta(doc)).toMatchObject({
      value: { packIds: ['law-de', ...many] },
      unreadable: [],
    });
    expect(() => {
      addPacks(doc, ['one-more']);
    }).toThrow();
    addPacks(doc, ['law-de']);
    expect(readMeta(doc).value.packIds).toHaveLength(50);
  });
});

describe('opening a project', () => {
  it('M01-01 bytes that are not Loro’s are refused', () => {
    const environment = seededEnvironment(2);
    for (const bytes of [[], [1, 2, 3], Array.from({ length: 4_000 }, (_, index) => index % 256)]) {
      expect(openProject(Uint8Array.from(bytes), environment)).toEqual({
        ok: false,
        error: { code: 'unreadable' },
      });
    }
  });

  it('M01-01 updates without those they build on are refused', () => {
    const doc = project();
    const before = doc.version();
    writeMeta(doc, { title: 'Später' });
    doc.commit();
    const late = doc.export({ mode: 'update', from: before });
    expect(openProject(late, seededEnvironment(2))).toEqual({
      ok: false,
      error: { code: 'incomplete' },
    });
  });

  it('M01-01 a project in a newer format is not opened, and its bytes stay as they are', () => {
    const doc = project();
    writeMeta(doc, { formatVersion: 2 });
    doc.commit();
    const bytes = doc.export({ mode: 'snapshot' });
    const copy = bytes.slice();
    expect(openProject(bytes, seededEnvironment(2))).toEqual({
      ok: false,
      error: { code: 'newer-format', formatVersion: 2 },
    });
    expect(bytes).toEqual(copy);
  });

  it('M01-01 what does not say its format is not opened: an empty document, one of another program', () => {
    const environment = seededEnvironment(2);
    for (const formatVersion of [undefined, null, '2', 2.5, 0, -3, 2 ** 53, { major: 2 }]) {
      const doc = new LoroDoc();
      doc.getMap('meta').set('title', 'Titel');
      if (formatVersion !== undefined) doc.getMap('meta').set('formatVersion', formatVersion);
      doc.commit();
      expect(openProject(doc.export({ mode: 'snapshot' }), environment)).toEqual({
        ok: false,
        error: { code: 'unknown-format' },
      });
    }
  });

  it('M01-01 a snapshot without its history is not opened as if it were whole', () => {
    const doc = project();
    writeMeta(doc, { title: 'Später' });
    doc.commit();
    const bytes = doc.export({ mode: 'shallow-snapshot', frontiers: doc.oplogFrontiers() });
    expect(openProject(bytes, seededEnvironment(2))).toEqual({
      ok: false,
      error: { code: 'incomplete' },
    });
  });
});

describe('what another device left in a field', () => {
  const withBrief = (write: (brief: LoroMap) => void): LoroDoc => {
    const doc = project();
    write(doc.getMap('brief'));
    doc.commit();
    return opened(doc.export({ mode: 'snapshot' }));
  };

  it('M01-01 a field with something else is named, keeps its default, and the others are read', () => {
    const doc = withBrief((brief) => {
      brief.set('deadline', 'next week');
      brief.set('wordLimit', 2.5);
      brief.set('audience', 'Seminar');
      brief.set('thesis', 7);
      brief.set('scope', 'plain words');
      brief.setContainer('pageLimit', new LoroMap());
      brief.set('fromNewerVersion', 1);
    });
    const { value, unreadable } = readBrief(doc);
    expect(unreadable.toSorted()).toEqual(['deadline', 'pageLimit', 'thesis', 'wordLimit']);
    expect(value).toMatchObject({ deadline: null, wordLimit: null, thesis: '', pageLimit: null });
    expect(value).toMatchObject({ audience: 'Seminar', scope: 'plain words' });
    // Reading changed nothing.
    expect(doc.getMap('brief').toJSON()).toMatchObject({
      deadline: 'next week',
      fromNewerVersion: 1,
    });
  });

  it('M01-01 a value far too long costs its field, not the project', () => {
    const doc = project();
    // So long that the expression for names runs out of stack when it gets to see it.
    const long = 'a-'.repeat(8_000_000);
    doc.getMap('brief').set('citationStyleId', long);
    doc.getMap('brief').set('audience', long);
    doc.getMap('meta').set('contentLang', `de-x-${long}`);
    (doc.getMap('meta').get('packIds') as LoroList).push(long);
    doc.commit();
    const read = opened(doc.export({ mode: 'snapshot' }));
    expect(readMeta(read)).toMatchObject({
      value: { title: NEW.title, contentLang: 'und', packIds: ['law-de'] },
      unreadable: ['contentLang', 'packIds'],
    });
    expect(readBrief(read).unreadable).toEqual(['audience', 'citationStyleId']);
  });

  it('M01-01 a pack can be switched on whatever stands in the place of the list', () => {
    const others = [
      (meta: LoroMap) => {
        meta.set('packIds', 'law-de');
      },
      (meta: LoroMap) => {
        meta.setContainer('packIds', new LoroMap());
      },
      (meta: LoroMap) => {
        meta.setContainer('packIds', new LoroList()).push('humanities');
      },
      (meta: LoroMap) => {
        const list = meta.ensureMergeableList('packIds');
        for (let index = 0; index < 1_000; index++) list.push('humanities');
      },
    ];
    const packs = others.map((write) => {
      const doc = createProject({ title: '', contentLang: 'en' }, seededEnvironment(1));
      write(doc.getMap('meta'));
      addPacks(doc, ['law-de']);
      doc.commit();
      expect(readMeta(opened(doc.export({ mode: 'snapshot' }))).unreadable).toEqual([]);
      return readMeta(doc).value.packIds;
    });
    const both = ['humanities', 'law-de'];
    expect(packs).toEqual([['law-de'], ['law-de'], both, both]);
  });

  it('M01-01 plain words in place of a text are shown, and go into the text with the next writing', () => {
    const doc = project();
    must(briefText(doc, 'question')).insert(0, 'Wer haftet?');
    for (const [covered, words] of [
      // Nobody took the words away that were there before, so they come back.
      [null, 'Wer haftet?'],
      ['', 'Wer haftet?'],
      ['Und wem? ', 'Und wem? Wer haftet?'],
    ] as const) {
      doc.getMap('brief').set('question', covered);
      const shown = { value: { question: covered ?? '' }, unreadable: [] };
      expect(readBrief(doc)).toMatchObject(shown);
      expect(must(briefText(doc, 'question')).toString()).toBe(words);
    }
  });

  it('M01-01 something else in place of a text is named and stays, and nobody writes there', () => {
    for (const write of [
      (brief: LoroMap) => {
        brief.set('question', 7);
      },
      (brief: LoroMap) => {
        brief.setContainer('question', new LoroList()).push(1);
      },
      (brief: LoroMap) => {
        brief.ensureMergeableMap('question').set('a', 1);
      },
    ]) {
      const doc = withBrief(write);
      const before = doc.toJSON() as unknown;
      expect(briefText(doc, 'question')).toEqual({ ok: false, error: { code: 'locked' } });
      expect(readBrief(doc)).toMatchObject({ value: { question: '' }, unreadable: ['question'] });
      expect(doc.toJSON()).toEqual(before);
    }
  });

  it('M01-01 a text that another program made is written into as it is', () => {
    const doc = withBrief((brief) => {
      brief.setContainer('question', new LoroText()).insert(0, 'Wer');
    });
    must(briefText(doc, 'question')).insert(3, '?');
    expect(readBrief(doc).value.question).toBe('Wer?');
  });

  it('M01-01 of a list of packs the readable entries count, no more than 50', () => {
    const doc = project();
    const packs = doc.getMap('meta').ensureMergeableList('packIds');
    packs.push('../escape');
    packs.push(7);
    for (let index = 0; index < 1_000; index++) packs.push(`pack-${String(index)}`);
    doc.commit();
    const { value, unreadable } = readMeta(opened(doc.export({ mode: 'snapshot' })));
    expect(unreadable).toEqual(['packIds']);
    expect(value.packIds.slice(0, 2)).toEqual(['law-de', 'pack-0']);
    expect(value.packIds).toHaveLength(50);
  });
});

describe('a project in several pieces', () => {
  const at = (payloads: readonly Uint8Array[], index: number): Uint8Array => {
    const payload = payloads[index];
    if (payload === undefined) throw new Error('No such piece');
    return payload;
  };
  const pieces = (): { doc: LoroDoc; payloads: readonly Uint8Array[] } => {
    const doc = project();
    const payloads = [doc.export({ mode: 'snapshot' })];
    for (const title of ['Eins', 'Zwei']) {
      const from = doc.version();
      writeMeta(doc, { title });
      doc.commit();
      payloads.push(doc.export({ mode: 'update', from }));
    }
    return { doc, payloads };
  };

  it('M01-03 is put together in any order, and says what is still waiting', () => {
    const { doc, payloads } = pieces();
    const loader = new ProjectLoader({ environment: seededEnvironment(2) });
    const all = must(versionsIn(at(payloads, 2)));
    expect(all).toEqual(new Map([[doc.peerIdStr, doc.opCount()]]));
    const taken = [0, 2].map((index) => must(loader.take(at(payloads, index))).isComplete);
    expect(taken).toEqual([true, false]);
    expect([loader.covers(must(versionsIn(at(payloads, 0)))), loader.covers(all)]).toEqual([
      true,
      false,
    ]);
    expect(must(loader.take(at(payloads, 1))).isComplete).toBe(true);
    expect(loader.covers(all)).toBe(true);
    expect(must(loader.finish()).toJSON()).toEqual(doc.toJSON());
  });

  it('M01-03 knows no versions in bytes that are not Loro’s', () => {
    const error = { code: 'unreadable' };
    expect(versionsIn(new Uint8Array([1, 2, 3]))).toEqual({ ok: false, error });
  });

  it('M01-03 tells apart what cannot be read and what Loro fails over', () => {
    const { payloads } = pieces();
    const loader = new ProjectLoader({ environment: seededEnvironment(2) });
    expect(loader.take(at(payloads, 0).slice(0, -5))).toEqual({
      ok: false,
      error: { code: 'unreadable' },
    });
    vi.spyOn(LoroDoc.prototype, 'import').mockImplementation(() => {
      throw trap('unreachable');
    });
    const error = { code: 'broken', isLoroBroken: false };
    expect(loader.take(at(payloads, 0))).toEqual({ ok: false, error });
    expect(openProject(at(payloads, 0), seededEnvironment(2))).toEqual({ ok: false, error });
    vi.restoreAllMocks();
  });

  it('M01-03d is what its history says, whatever a snapshot claims, if it is asked to', () => {
    const { doc, payloads } = pieces();
    const [other, environment] = [project(3), seededEnvironment(2)];
    writeMeta(other, { title: 'Untergeschoben' });
    other.commit();
    const forged = withStateOf(
      doc.export({ mode: 'snapshot' }),
      other.export({ mode: 'snapshot' }),
    );
    const load = (isFromHistory: boolean): LoroDoc => {
      const loader = new ProjectLoader({ environment, isFromHistory });
      must(loader.take(forged));
      must(loader.take(at(payloads, 1)));
      return must(loader.finish());
    };
    expect(load(false).toJSON()).toEqual(other.toJSON());
    const loaded = load(true);
    expect(loaded.toJSON()).toEqual(doc.toJSON());
    // And it is a document like any other.
    const peer = loaded.peerIdStr;
    writeMeta(loaded, { title: 'Drei' });
    loaded.commit();
    expect([loaded.isDetached(), loaded.peerIdStr]).toEqual([false, peer]);
    expect(loaded.version().get(peer)).toBe(1);
    expect(opened(loaded.export({ mode: 'snapshot' })).toJSON()).toEqual(loaded.toJSON());
  });

  it('M01-03d never panics over a forged state, and reads the same from the history', () => {
    const doc = createProject({ title: 'T', contentLang: 'de' }, seededEnvironment(1));
    const [environment, { randomBytes }] = [seededEnvironment(2), seededEnvironment(3)];
    const [snapshot, honest] = [doc.export({ mode: 'snapshot' }), doc.toJSON() as unknown];
    const outcomes = new Map<string, number>();
    for (let round = 0; round < 1_000; round++) {
      const [high = 0, low = 0, byte = 0] = randomBytes(3);
      const forged = withStateByte(snapshot, high * 256 + low, byte);
      const load = (isFromHistory: boolean): Result<LoroDoc, { readonly code: string }> => {
        const loader = new ProjectLoader({ environment, isFromHistory });
        const taken = loader.take(forged);
        return taken.ok ? loader.finish() : taken;
      };
      const byState = load(false);
      const outcome = byState.ok ? 'ok' : byState.error.code;
      outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
      if (byState.ok) readOutline(byState.value);
      expect(must(load(true)).toJSON()).toEqual(honest);
    }
    expect([...outcomes.keys()].toSorted()).toEqual(expect.arrayContaining(['ok', 'unreadable']));
    expect(outcomes.has('broken')).toBe(false);
  });

  it('M01-03d a forged update shows when it is taken in, and never stands for another', () => {
    const doc = project();
    const question = must(briefText(doc, 'question'));
    question.insert(0, 'Wem gehört der Mond? ');
    doc.commit();
    const [snapshot, from] = [doc.export({ mode: 'snapshot' }), doc.version()];
    question.insert(20, 'Und warum?');
    question.delete(4, 7);
    doc.commit();
    const update = doc.export({ mode: 'update', from });
    const { randomBytes } = seededEnvironment(3);
    for (let round = 0; round < 1_000; round++) {
      const [index = 0, byte = 0] = randomBytes(2);
      const forged = withUpdateByte(update, index, byte);
      const [byState, fromHistory] = [false, true].map((isFromHistory) => {
        const loader = new ProjectLoader({ environment: seededEnvironment(2), isFromHistory });
        must(loader.take(snapshot));
        const taken = loader.take(forged);
        // Whatever it is, the project opens.
        const loaded = must(loader.finish());
        return [taken, loaded.toJSON() as unknown];
      });
      expect(fromHistory).toEqual(byState);
    }

    // Alone it cannot be told from the document any more, which is of no use then.
    const whole = doc.export({ mode: 'update' });
    const outcomes = new Map<string, number>();
    for (let round = 0; round < 1_500; round++) {
      const [high = 0, low = 0, byte = 0] = randomBytes(3);
      const forged = withUpdateByte(whole, high * 256 + low, byte);
      const taken = [false, true].map((isFromHistory) => {
        const loader = new ProjectLoader({ environment: seededEnvironment(2), isFromHistory });
        const result = loader.take(forged);
        return result.ok ? 'ok' : result.error.code;
      });
      const outcome = taken.join();
      outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
    }
    expect([...outcomes.keys()].toSorted()).toEqual([
      'ok,ok',
      'unreadable,broken',
      'unreadable,unreadable',
    ]);
  });

  it('M01-03d says so if Loro fails when the project is read', () => {
    const { payloads } = pieces();
    const loader = new ProjectLoader({ environment: seededEnvironment(2) });
    must(loader.take(at(payloads, 0)));
    vi.spyOn(LoroDoc.prototype, 'toJSON').mockImplementationOnce(() => {
      throw trap('unreachable');
    });
    const error = { code: 'broken', isLoroBroken: false };
    expect(loader.finish()).toEqual({ ok: false, error });
    vi.restoreAllMocks();
  });
});
