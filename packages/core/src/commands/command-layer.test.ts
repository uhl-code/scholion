import type { LoroDoc, LoroMap, LoroText } from 'loro-crdt';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createProject, readBrief, readMeta } from '../document/index.ts';
import { openProject } from '../document/project.ts';
import { failure, success } from '../result.ts';
import type { BriefText } from '../schema/brief.ts';
import { seededEnvironment } from '../testing/environment.ts';
import { must } from '../testing/outline-script.ts';
import { editBriefText, setBrief } from './brief.ts';
import { type Call, CommandLayer } from './command-layer.ts';
import { command } from './command.ts';
import { addPacks, renameProject, setContentLanguage } from './project.ts';
import { MAX_STEPS } from './undo-stack.ts';

const opened: { free(): void }[] = [];
afterEach(() => {
  for (const item of opened.splice(0).reverse()) item.free();
});

/** An open project with a clock that stands still until a test moves it. */
class Session {
  readonly doc: LoroDoc;
  readonly layer: CommandLayer;
  time = 1_000;

  constructor(doc: LoroDoc, seed: number) {
    this.doc = doc;
    this.layer = new CommandLayer(doc, { ...seededEnvironment(seed), now: () => this.time });
    opened.push(doc, this.layer);
  }

  get title(): string {
    return readMeta(this.doc).value.title;
  }

  text(field: BriefText = 'question'): string {
    return readBrief(this.doc).value[field];
  }

  /** Types letter after letter, 100 ms apart, at a place in the question or another text. */
  type(letters: string, at = this.text().length, field: BriefText = 'question'): void {
    for (const [index, insert] of Array.from(letters).entries()) {
      this.time += 100;
      this.edit({ at: at + index, remove: '', insert }, { typing: {} }, field);
    }
  }

  edit(
    edit: { at: number; remove: string; insert: string },
    call: Call = {},
    field: BriefText = 'question',
  ): void {
    must(this.layer.run(editBriefText, { field, edit }, call));
  }

  /** What the question says after each undo, until there is nothing left. */
  undoAll(): string[] {
    const seen: string[] = [];
    while (this.layer.undo().kind === 'undone') seen.push(this.text());
    return seen;
  }
}

/** Every way to write is refused, and nothing is written. */
function expectEnded({ doc, layer }: Session, error: object): void {
  const before = doc.opCount();
  const refusal = { ok: false, error };
  expect(layer.ended).toEqual(error);
  expect([layer.canUndo, layer.canRedo]).toEqual([false, false]);
  expect(layer.run(renameProject, { title: 'X' })).toEqual(refusal);
  const edit = { at: 0, remove: '', insert: 'x' };
  expect(layer.run(editBriefText, { field: 'question', edit }, { typing: {} })).toEqual(refusal);
  expect(layer.undo()).toEqual({ kind: 'refused', error });
  expect(layer.redo()).toEqual({ kind: 'refused', error });
  expect(layer.receive(new Uint8Array())).toEqual(refusal);
  expect(doc.opCount()).toBe(before);
}

const start = (): Session =>
  new Session(createProject({ title: 'T', contentLang: 'de' }, seededEnvironment(1)), 2);

/** The same project on another device. */
function other(from: Session, seed = 3): Session {
  const bytes = from.doc.export({ mode: 'snapshot' });
  return new Session(must(openProject(bytes, seededEnvironment(seed))), seed + 1);
}

function exchange(a: Session, b: Session): void {
  for (const [to, from] of [
    [a, b],
    [b, a],
  ] as const)
    must(to.layer.receive(from.doc.export({ mode: 'update', from: to.doc.oplogVersion() })));
}

describe('commands', () => {
  it('APP-09 each is one step that undo takes back and redo brings again, with its name', () => {
    const { doc, layer } = start();
    expect([layer.canUndo, layer.canRedo]).toEqual([false, false]);
    expect(layer.undo()).toEqual({ kind: 'nothing' });
    must(layer.run(renameProject, { title: 'New' }));
    must(layer.run(setBrief, { wordLimit: 5_000, deadline: '2027-03-15' }));
    must(layer.run(setContentLanguage, { contentLang: 'la' }));
    must(layer.run(addPacks, { ids: ['law-de'] }));
    const end = doc.toJSON() as unknown;
    const names = ['project.addPacks', 'project.setContentLanguage', 'brief.set', 'project.rename'];
    for (const name of names) expect(layer.undo()).toEqual({ kind: 'undone', command: name });
    expect(layer.undo()).toEqual({ kind: 'nothing' });
    expect(readMeta(doc).value).toMatchObject({ title: 'T', contentLang: 'de', packIds: [] });
    expect(readBrief(doc).value).toMatchObject({ wordLimit: null, deadline: null });
    expect([layer.canUndo, layer.canRedo]).toEqual([false, true]);
    for (const name of names.toReversed())
      expect(layer.redo()).toEqual({ kind: 'redone', command: name });
    expect(layer.redo()).toEqual({ kind: 'nothing' });
    expect(doc.toJSON()).toEqual(end);
  });

  it('APP-09 one that changes nothing is no step, and leaves what redo brings back', () => {
    const { doc, layer } = start();
    must(layer.run(renameProject, { title: 'New' }));
    must(layer.run(setBrief, { pageLimit: 20 }));
    layer.undo();
    const before = doc.opCount();
    must(layer.run(renameProject, { title: 'New' }));
    must(layer.run(setBrief, { pageLimit: null }));
    must(layer.run(setBrief, {}));
    must(layer.run(addPacks, { ids: [] }));
    expect(doc.opCount()).toBe(before);
    expect(layer.redo()).toEqual({ kind: 'redone', command: 'brief.set' });
    layer.undo();
    expect(layer.undo()).toEqual({ kind: 'undone', command: 'project.rename' });
  });

  it('APP-09 a step that another device has left without effect is passed over', () => {
    const a = start();
    must(a.layer.run(renameProject, { title: 'A' }));
    must(a.layer.run(setBrief, { pageLimit: 20 }));
    const b = other(a);
    must(b.layer.run(setBrief, { pageLimit: 30 }));
    exchange(a, b);
    expect(a.layer.undo()).toEqual({ kind: 'undone', command: 'project.rename' });
    expect(readBrief(a.doc).value.pageLimit).toBe(30);
    // Nor does undo take back what the other device did.
    expect(a.layer.undo()).toEqual({ kind: 'nothing' });
  });

  it('M01-02 what does not fit the form, or may not be called, is refused, and nothing is written', () => {
    const { doc, layer } = start();
    const before = doc.opCount();
    const wrong = layer.run(setBrief, { wordLimit: -1, deadline: 'soon' });
    expect(wrong).toMatchObject({
      ok: false,
      error: {
        ...{ code: 'invalid-arguments', command: 'brief.set' },
        issues: [{ path: 'deadline' }, { path: 'wordLimit' }],
      },
    });
    const unknown = { title: 'x', more: 1 };
    expect(layer.run(renameProject, unknown).ok).toBe(false);
    expect(layer.run(renameProject, { title: 'x'.repeat(10_001) }).ok).toBe(false);
    expect(layer.run(setBrief, { pageLimit: 2 }, { caller: 'mcp-apply', source: 'mcp' })).toEqual({
      ok: false,
      error: { code: 'not-allowed', command: 'brief.set', caller: 'mcp-apply' },
    });
    const ids = Array.from({ length: 50 }, (_, index) => `pack-${String(index)}`);
    expect(layer.run(addPacks, { ids }).ok).toBe(true);
    layer.undo();
    must(layer.run(addPacks, { ids: ['other'] }));
    const full = doc.opCount();
    expect(layer.run(addPacks, { ids })).toEqual({
      ...{ ok: false, error: { code: 'too-many-packs', limit: 50 } },
    });
    expect(doc.opCount()).toBe(full);
    expect(full).toBeGreaterThan(before);
  });

  it('M01-02 a commit says where a change comes from, unless it is the author', () => {
    const { doc, layer } = start();
    const messageOf = (counter: number): string | undefined =>
      doc.getChangeAt({ peer: doc.peerIdStr, counter }).message;
    must(layer.run(renameProject, { title: 'A' }));
    const mine = doc.opCount() - 1;
    const open = command({ ...renameProject, callers: ['ui', 'mcp-apply'] });
    must(layer.run(open, { title: 'B' }, { caller: 'mcp-apply', source: 'mcp' }));
    const theirs = doc.opCount() - 1;
    must(layer.run(renameProject, { title: 'C' }, { source: 'ai' }));
    const accepted = doc.opCount() - 1;
    must(layer.run(renameProject, { title: 'D' }));
    expect([mine, theirs, accepted, doc.opCount() - 1].map(messageOf)).toEqual([
      ...[undefined, 'mcp:project.rename', 'ai:project.rename', undefined],
    ]);
    // @ts-expect-error Nobody but the author goes without saying where a change comes from.
    const nameless: Call = { caller: 'mcp-apply' };
    // @ts-expect-error Nor does anybody else say that it was the author.
    const disguised: Call = { caller: 'mcp-apply', source: 'ui' };
    expect([nameless, disguised]).toHaveLength(2);
  });

  it('M01-02 undoing the first pack leaves the one that another device switched on', () => {
    const a = start();
    const b = other(a);
    must(a.layer.run(addPacks, { ids: ['law-de'] }));
    must(b.layer.run(addPacks, { ids: ['math'] }));
    exchange(a, b);
    expect(readMeta(a.doc).value.packIds.toSorted()).toEqual(['law-de', 'math']);
    a.layer.undo();
    exchange(a, b);
    expect(readMeta(a.doc).value.packIds).toEqual(['math']);
  });

  it('M01-02 a list that is missing is made apart from the step, so undo leaves what came later', () => {
    const a = start();
    a.doc.getMap('meta').delete('packIds');
    a.doc.commit({ origin: 'sys:test' });
    must(a.layer.run(addPacks, { ids: ['law-de'] }));
    const b = other(a);
    must(b.layer.run(addPacks, { ids: ['math'] }));
    exchange(a, b);
    a.layer.undo();
    exchange(a, b);
    for (const { doc } of [a, b]) expect(readMeta(doc).value.packIds).toEqual(['math']);
  });

  it('M01-02 reads that commit in the middle of a command change neither its name nor its step', () => {
    const { doc, layer } = start();
    must(layer.run(renameProject, { title: 'before' }));
    const read = (name: string) => {
      for (const time of [1, 2, 3]) {
        doc.getMap('test').set(name, time);
        // Loro commits what is there before it exports (M00-10d).
        doc.export({ mode: 'snapshot' });
      }
      doc.getMap('test').set(name, 4);
      return success(null);
    };
    const reading = command({
      name: 'test.read',
      args: z.null(),
      callers: ['ui'],
      prepare: () => read('prepared'),
      run: () => read('run'),
    });
    const origins: (string | undefined)[] = [];
    const stop = doc.subscribe(({ origin }) => origins.push(origin));
    const from = doc.opCount();
    must(layer.run(reading, null, { source: 'ai' }));
    stop();
    expect(origins).toEqual([
      ...Array.from({ length: 4 }, () => 'sys:test.read'),
      ...Array.from({ length: 4 }, () => 'test.read'),
    ]);
    const messages = Array.from({ length: 8 }, (_, index) => index + from).map(
      (counter) => doc.getChangeAt({ peer: doc.peerIdStr, counter }).message,
    );
    expect(messages.slice(4)).toEqual(Array.from({ length: 4 }, () => 'ai:test.read'));
    expect(layer.undo()).toEqual({ kind: 'undone', command: 'test.read' });
    expect(doc.getMap('test').toJSON()).toEqual({ prepared: 4 });
    expect(layer.undo()).toEqual({ kind: 'undone', command: 'project.rename' });
  });

  it('M01-02 what a command prepares is no part of the step', () => {
    const { doc, layer } = start();
    const made = command({
      name: 'test.make',
      args: z.null(),
      callers: ['ui'],
      prepare: () => {
        doc.getMap('test').set('born', true);
        return success('prepared');
      },
      run: (work, _args, prepared) => {
        work.doc.getMap('test').set('placed', prepared);
        return success(prepared);
      },
    });
    must(layer.run(renameProject, { title: 'A' }));
    layer.undo();
    // It leaves what redo brings back, as long as the author's part writes nothing.
    const onlyPrepared = command({ ...made, run: () => success('') });
    must(layer.run(onlyPrepared, null));
    expect(layer.redo()).toMatchObject({ kind: 'redone' });
    expect(layer.run(made, null)).toEqual({ ok: true, value: 'prepared' });
    expect(doc.getMap('test').toJSON()).toEqual({ born: true, placed: 'prepared' });
    expect(layer.undo()).toEqual({ kind: 'undone', command: 'test.make' });
    expect(doc.getMap('test').toJSON()).toEqual({ born: true });
    expect(layer.undo()).toEqual({ kind: 'undone', command: 'project.rename' });
  });

  it.each([
    ['run', 'throws'],
    ['run', 'fails'],
    ['prepare', 'throws'],
    ['prepare', 'fails'],
  ] as const)(
    'M01-02 one whose %s %s halfway leaves the document as it was, and no step that would take back the wrong letters',
    (part, how) => {
      const session = start();
      const { doc, layer } = session;
      session.type('Why so?');
      const before = doc.toJSON() as unknown;
      const half = () => {
        doc.getMap('meta').set('title', 'half');
        (doc.getMap('brief').get('question') as LoroText).delete(1, 3);
        // Some reads commit what is there (M00-10d).
        doc.export({ mode: 'snapshot' });
        doc.getMap('brief').delete('question');
        doc.getMap('meta').delete('contentLang');
        if (how === 'throws') throw new Error('a mistake');
        return failure({ code: 'late' as const });
      };
      const broken = command({
        ...{ name: 'test.break', args: z.null(), callers: ['ui'] },
        prepare: () => (part === 'prepare' ? half() : success(null)),
        run: () => (part === 'run' ? half() : success(null)),
      });
      expect(() => layer.run(broken, null)).toThrow(how === 'throws' ? 'a mistake' : 'halfway');
      expect(doc.toJSON()).toEqual(before);
      expect([layer.canUndo, layer.canRedo]).toEqual([false, false]);
      // And the next ones run.
      session.type(' And how?');
      expect(session.undoAll()).toEqual(['Why so? And ', 'Why so? ', 'Why so?']);
    },
  );

  it('M01-02 one that throws before it writes leaves nothing for the next one, and the steps as they are', () => {
    for (const part of ['prepare', 'run'] as const) {
      const session = start();
      const { doc, layer } = session;
      must(layer.run(renameProject, { title: 'A' }));
      const broken = command({
        ...{ name: 'test.break', args: z.null(), callers: ['ui'], run: () => success(null) },
        [part]: () => {
          throw new Error('a mistake');
        },
      });
      expect(() => layer.run(broken, null, { source: 'ai' })).toThrow('a mistake');
      const origins: (string | undefined)[] = [];
      const stop = doc.subscribe(({ origin }) => origins.push(origin));
      expect(layer.undo()).toEqual({ kind: 'undone', command: 'project.rename' });
      stop();
      expect(origins).toEqual(['undo']);
      const last = { peer: doc.peerIdStr, counter: doc.opCount() - 1 };
      expect(doc.getChangeAt(last).message).toBeUndefined();
    }
  });

  it('M01-02 something written beside the commands is noticed, whatever comes next', () => {
    for (const next of [
      ({ layer }: Session) => layer.run(renameProject, { title: 'B' }),
      ({ layer }: Session) => layer.undo(),
      ({ layer }: Session) => layer.redo(),
      ({ layer }: Session) => layer.receive(new Uint8Array()),
    ]) {
      const session = start();
      must(session.layer.run(renameProject, { title: 'A' }));
      session.doc.getMap('meta').set('title', 'x');
      expect(() => next(session)).toThrow('beside');
    }
  });

  it('M01-02 one that is refused, or changes nothing, leaves what another program wrote', () => {
    const { doc, layer } = start();
    const [brief, meta] = [doc.getMap('brief'), doc.getMap('meta')];
    brief.set('question', 'words of another program');
    brief.delete('thesis');
    brief.set('scope', 7);
    meta.set('packIds', 'math,law-de');
    doc.commit({ origin: 'sys:test' });
    const before = doc.opCount();
    const edit = { at: 3, remove: 'zzz', insert: 'x' };
    const outdated = { ok: false, error: { code: 'outdated' } };
    expect(layer.run(editBriefText, { field: 'question', edit })).toEqual(outdated);
    expect(layer.run(editBriefText, { field: 'thesis', edit })).toEqual(outdated);
    const first = { at: 0, remove: '', insert: 'x' };
    expect(layer.run(editBriefText, { field: 'scope', edit: first })).toEqual({
      ...{ ok: false, error: { code: 'locked' } },
    });
    must(layer.run(addPacks, { ids: [] }));
    expect(doc.opCount()).toBe(before);
    // What the author then writes goes into the same words, and undo takes back no more than that.
    must(
      layer.run(editBriefText, { field: 'question', edit: { at: 0, remove: 'w', insert: 'W' } }),
    );
    expect(readBrief(doc).value.question).toBe('Words of another program');
    layer.undo();
    expect(readBrief(doc).value.question).toBe('words of another program');
  });

  it('APP-09 a thousand steps can be taken back, not only the hundred that Loro keeps by itself', () => {
    const { layer, doc } = start();
    for (let index = 0; index <= MAX_STEPS; index++) {
      must(layer.run(renameProject, { title: String(index) }));
    }
    let steps = 0;
    while (layer.undo().kind === 'undone') steps += 1;
    expect(steps).toBe(MAX_STEPS);
    expect(readMeta(doc).value.title).toBe('0');
  });
});

describe('typing', () => {
  it('APP-09 is taken back a word at a time, however fast or slowly it was typed', () => {
    const session = start();
    session.type('Why is it so?');
    expect(session.undoAll()).toEqual(['Why is it ', 'Why is ', 'Why ', '']);
    expect(session.layer.redo()).toEqual({ kind: 'redone', command: 'brief.editText' });
    expect(session.text()).toBe('Why ');
  });

  it('APP-09 a word that comes with its blank in front is one of its own', () => {
    const session = start();
    for (const insert of ['Why', ' is', ' it', ' so', '?']) {
      session.time += 300;
      session.edit({ at: session.text().length, remove: '', insert }, { typing: {} });
    }
    expect(session.undoAll()).toEqual(['Why is it', 'Why is', 'Why', '']);
  });

  it('APP-09 a pause, another place, another text, and another command end a step', () => {
    const session = start();
    session.type('ab');
    session.time += 399;
    session.type('cd');
    session.time += 400;
    session.type('ef');
    session.type('X', 1);
    session.type('YZ', 2);
    expect(session.text()).toBe('aXYZbcdef');
    session.type('thesis', 0, 'thesis');
    session.type('!');
    must(session.layer.run(renameProject, { title: 'New' }));
    session.type('?');
    expect(session.undoAll()).toEqual([
      ...['aXYZbcdef!', 'aXYZbcdef!', 'aXYZbcdef', 'aXYZbcdef'],
      ...['abcdef', 'abcd', ''],
    ]);
  });

  it('APP-09 letters that are replaced by the same ones are no step', () => {
    const session = start();
    session.type('ab');
    session.time += 600;
    session.type('c');
    session.edit({ at: 1, remove: 'bc', insert: 'b' }, { typing: {} });
    expect(session.text()).toBe('ab');
    expect(session.undoAll()).toEqual(['']);
    expect(session.layer.redo()).toEqual({ kind: 'redone', command: 'brief.editText' });
    expect(session.text()).toBe('ab');
  });

  it('APP-09 deleting the letters just typed belongs to the step, pasting and cutting do not', () => {
    const session = start();
    session.type('wrod');
    for (const remove of ['d', 'o'])
      session.edit({ at: session.text().length - 1, remove, insert: '' }, { typing: {} });
    session.type('ord');
    expect(session.text()).toBe('wrord');
    session.edit({ at: 5, remove: '', insert: 'pasted' });
    session.edit({ at: 0, remove: 'wrord', insert: '' });
    expect(session.undoAll()).toEqual(['wrordpasted', 'wrord', '']);
  });

  it('APP-09 what an input method composes is one step, however long it takes and whatever it replaces', () => {
    const session = start();
    session.type('x ');
    const composition = { typing: { composition: 1 } };
    session.edit({ at: 2, remove: '', insert: 'に' }, composition);
    session.time += 9_000;
    session.edit({ at: 2, remove: 'に', insert: 'にほ' }, composition);
    session.edit({ at: 2, remove: 'にほ', insert: '日本' }, composition);
    session.edit({ at: 4, remove: '', insert: '語' }, { typing: { composition: 2 } });
    session.edit({ at: 0, remove: 'x', insert: 'y' }, { typing: { composition: 2 } });
    expect(session.text()).toBe('y 日本語');
    // The second composition goes on with the first, as typing does.
    expect(session.undoAll()).toEqual(['x ', '']);
  });

  it('APP-09 another device’s change of the same text ends a step, one elsewhere does not', () => {
    const a = start();
    const b = other(a);
    a.type('ab');
    must(b.layer.run(renameProject, { title: 'B' }));
    exchange(a, b);
    a.type('cd');
    b.edit({ at: 0, remove: '', insert: '! ' });
    exchange(a, b);
    a.type('ef');
    expect(a.text()).toMatch(/^! abcdef$|^ab! cdef$/);
    expect(a.undoAll()).toEqual(['! abcd', '! ']);
    expect(a.title).toBe('B');
  });

  it('APP-09 another device’s change ends a step even where the cursor stays in place', () => {
    const a = start();
    a.type('ab');
    const b = other(a);
    b.edit({ at: 2, remove: '', insert: '!' });
    exchange(a, b);
    a.type('cd', 2);
    expect(a.undoAll()).toEqual(['ab!', '!']);
  });

  it('APP-09 the same place in another text is another step', () => {
    const session = start();
    session.edit({ at: 0, remove: '', insert: 'xy' }, {}, 'thesis');
    session.type('ab');
    session.type('cd', 2, 'thesis');
    expect(session.layer.undo()).toMatchObject({ kind: 'undone' });
    expect([session.text(), session.text('thesis')]).toEqual(['ab', 'xy']);
  });

  it('M01-02 a change made for other words is refused', () => {
    const session = start();
    session.edit({ at: 0, remove: '', insert: 'a😀b' });
    const edit = (at: number, remove: string, insert: string) =>
      session.layer.run(editBriefText, { field: 'question', edit: { at, remove, insert } });
    for (const [at, remove] of [
      [0, 'b'],
      [5, ''],
      [4, 'bc'],
      [2, ''],
    ] as const)
      expect(edit(at, remove, 'x')).toEqual({ ok: false, error: { code: 'outdated' } });
    // Half a character is no text at all.
    expect(edit(1, '\uD83D', '')).toMatchObject({ error: { code: 'invalid-arguments' } });
    expect(edit(0, '', '\uDE00')).toMatchObject({ error: { code: 'invalid-arguments' } });
    expect(session.text()).toBe('a😀b');
    must(edit(1, '😀', '–'));
    expect(session.text()).toBe('a–b');
    expect(edit(1, '–', '–')).toEqual({ ok: true, value: false });
  });
});

describe('what other devices wrote', () => {
  it('M01-02 is taken in, or refused when it is no change at all', () => {
    const a = start();
    const b = other(a);
    const from = a.doc.oplogVersion();
    must(a.layer.run(renameProject, { title: 'A' }));
    const second = a.doc.oplogVersion();
    must(a.layer.run(renameProject, { title: 'B' }));
    const late = a.doc.export({ mode: 'update', from: second });
    expect(b.layer.receive(late)).toEqual({ ok: true, value: { isComplete: false } });
    expect(b.title).toBe('T');
    const all = a.doc.export({ mode: 'update', from });
    expect(b.layer.receive(all)).toEqual({ ok: true, value: { isComplete: true } });
    expect(b.title).toBe('B');
    expect(b.layer.canUndo).toBe(false);
    const broken = { ok: false, error: { code: 'unreadable' } };
    expect(b.layer.receive(new Uint8Array([1, 2, 3]))).toEqual(broken);
    expect(b.layer.receive(all.slice(0, -4))).toEqual(broken);
    expect(b.title).toBe('B');
  });

  it('M01-02 never makes it another project, or one that cannot be opened again', () => {
    for (const write of [
      (meta: LoroMap) => {
        meta.delete('formatVersion');
      },
      (meta: LoroMap) => {
        meta.set('formatVersion', 'none');
      },
      (meta: LoroMap) => {
        meta.set('formatVersion', 0);
      },
      (meta: LoroMap) => {
        meta.delete('projectId');
      },
      (meta: LoroMap) => {
        meta.set('projectId', 'prj-00000000');
      },
    ]) {
      const a = start();
      const b = other(a);
      const { projectId } = readMeta(a.doc).value;
      a.type('ab');
      const from = b.doc.oplogVersion();
      b.doc.getMap('meta').set('title', 'B');
      write(b.doc.getMap('meta'));
      b.doc.commit();
      must(a.layer.receive(b.doc.export({ mode: 'update', from })));
      const reopened = must(openProject(a.doc.export({ mode: 'snapshot' }), seededEnvironment(9)));
      opened.push(reopened);
      expect(readMeta(reopened).value).toMatchObject({ projectId, formatVersion: 1, title: 'B' });
      // It is no step of the author's, and typing goes on in a new one.
      a.type('cd');
      expect(a.undoAll()).toEqual(['ab', '']);
    }
  });

  it('M01-02 is named when it comes from a later version of the app, and stays', () => {
    const a = start();
    const b = other(a);
    b.doc.getMap('meta').set('formatVersion', 2);
    b.doc.commit();
    const before = a.doc.opCount();
    expect(a.layer.receive(b.doc.export({ mode: 'snapshot' }))).toEqual({
      ...{ ok: false, error: { code: 'newer-format', formatVersion: 2 } },
    });
    expect(readMeta(a.doc).value.formatVersion).toBe(2);
    expect(a.doc.opCount()).toBe(before + 1);
  });

  it('M01-02b lets nobody write any more once a later version has changed the format', () => {
    const a = start();
    const b = other(a);
    a.type('ab');
    a.type('cd', 0);
    a.layer.undo();
    b.doc.getMap('meta').set('formatVersion', 2);
    b.doc.commit();
    a.layer.receive(b.doc.export({ mode: 'snapshot' }));
    const error = { code: 'newer-format', formatVersion: 2 };
    expectEnded(a, error);
    // Nor in a layer that somebody makes for the document as it is now.
    const later = new CommandLayer(a.doc, seededEnvironment(5));
    opened.push(later);
    const before = a.doc.opCount();
    expect(later.ended).toEqual(error);
    expect(later.run(renameProject, { title: 'X' })).toEqual({ ok: false, error });
    expect(a.doc.opCount()).toBe(before);
  });

  it('M01-03d somebody who writes under the ID of this session ends it, before their changes are in', () => {
    const a = start();
    a.type('ab');
    const before = a.doc.toJSON() as unknown;
    // An honest device sends back what it has of this session: that is no reason.
    const b = other(a);
    expect(must(a.layer.receive(b.doc.export({ mode: 'snapshot' })))).toEqual({ isComplete: true });
    expect(a.layer.ended).toBeUndefined();

    b.doc.setPeerId(a.doc.peerIdStr);
    b.doc.getMap('meta').set('title', 'B');
    b.doc.commit();
    const error = { code: 'taken-peer' };
    expect(a.layer.receive(b.doc.export({ mode: 'update' }))).toEqual({ ok: false, error });
    expect(a.doc.toJSON()).toEqual(before);
    expectEnded(a, error);
    const reopened = must(openProject(a.doc.export({ mode: 'snapshot' }), seededEnvironment(9)));
    opened.push(reopened);
    expect(reopened.peerIdStr).not.toBe(a.doc.peerIdStr);
    expect(reopened.toJSON()).toEqual(before);
  });
});
