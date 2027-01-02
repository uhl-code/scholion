// The faults in Loro that the command layer and the ledger work around (ADR-0003, M00-10d), each in
// its smallest form. A test that fails after an update is good news: then the rule that it stands
// for can go, and ADR-0003 says so.
import { Cursor, type LoroDoc, type LoroText, UndoManager } from 'loro-crdt';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { must } from '../testing/outline-script.ts';
import { seededEnvironment } from '../testing/index.ts';
import { briefText } from './brief.ts';
import { createProject, openProject } from './project.ts';

/** Two devices with the same project, whose question is `question`. */
function devices(question: string): readonly [LoroDoc, LoroDoc] {
  const origin = createProject({ title: '', contentLang: 'de' }, seededEnvironment(3));
  must(briefText(origin, 'question')).insert(0, question);
  origin.commit();
  const open = (seed: number): LoroDoc => {
    const result = openProject(origin.export({ mode: 'snapshot' }), seededEnvironment(seed));
    if (!result.ok) throw new Error(result.error.code);
    return result.value;
  };
  return [open(1), open(2)];
}

const question = (doc: LoroDoc): LoroText => must(briefText(doc, 'question'));

function sync(to: LoroDoc, from: LoroDoc): void {
  to.import(from.export({ mode: 'update', from: to.oplogVersion() }));
}

/** The core compiles without the types of a browser or Node. */
const { console } = globalThis as unknown as {
  console: Record<'log' | 'warn' | 'error', (...args: unknown[]) => void>;
};

/** Loro reports a panic on the console, which would fail the test. */
function quietLoro(): readonly string[] {
  const messages: string[] = [];
  for (const method of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => {
      messages.push(args.map(String).join(' '));
    });
  }
  return messages;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('faults of Loro 1.21.4', () => {
  /** What device a sees after each undo; device b types `typed` and deletes it again. */
  function undoAfter(typed: string): string[] {
    const [a, b] = devices('ab');
    const manager = new UndoManager(a, { mergeInterval: 0 });
    const change = (doc: LoroDoc, edit: (text: LoroText) => void): void => {
      edit(question(doc));
      doc.commit();
    };
    const seen: string[] = [];
    const undo = (): void => {
      manager.undo();
      seen.push(question(a).toString());
    };
    try {
      change(a, (text) => {
        text.delete(0, 1);
      });
      change(b, (text) => {
        text.insert(0, `c${typed}`);
      });
      sync(a, b);
      change(b, (text) => {
        text.delete(1, typed.length);
      });
      change(a, (text) => {
        text.insert(0, 'a');
      });
      undo();
      sync(b, a);
      sync(a, b);
      change(a, (text) => {
        text.insert(0, 'de');
      });
      change(b, (text) => text.splice(0, text.length, 'f'));
      sync(b, a);
      sync(a, b);
      undo();
      undo();
    } catch (error) {
      seen.push(String(error));
      // Broken from here on: reading and exporting work, a change traps when it is committed.
      expect(a.export({ mode: 'snapshot' }).length).toBeGreaterThan(0);
      expect(() => {
        change(a, (text) => {
          text.insert(0, 'g');
        });
      }).toThrow(/unreachable/);
    }
    return seen;
  }

  it('M00-10d undo panics after the other device typed and deleted a character outside the BMP', () => {
    expect(undoAfter('X')).toEqual(['cXb', 'f', 'af']);
    const messages = quietLoro();
    expect(undoAfter('😀')).toEqual(['c😀b', 'f', 'RuntimeError: unreachable']);
    expect(messages[0]).toMatch(/panicked at .*string_slice\.rs/);
  });

  it('M00-10d a document opened after the panic works: the WebAssembly behind it is not broken', () => {
    quietLoro();
    expect(undoAfter('😀')).toHaveLength(3);
    const [a, b] = devices('Neu');
    question(a).insert(3, '?');
    a.commit();
    sync(b, a);
    expect(question(b).toString()).toBe('Neu?');
  });

  it('M00-10d a cursor carried by undo moves one place too far for a character outside the BMP inserted in front of it', () => {
    const offsetAfter = (inserted: string): number | undefined => {
      const [doc] = devices('Eins. Zwei. Drei.');
      const text = question(doc);
      const fresh = text.getCursor(6)?.encode();
      if (fresh === undefined) throw new Error('no cursor');
      let returned: Cursor | undefined;
      const manager = new UndoManager(doc, {
        mergeInterval: 0,
        excludeOriginPrefixes: ['sys:'],
        onPush: () => ({ value: null, cursors: [Cursor.decode(fresh)] }),
        onPop: (_isUndo, { cursors }) => {
          returned = cursors[0];
        },
      });
      text.delete(6, 6);
      doc.commit();
      text.insert(0, inserted);
      doc.commit({ origin: 'sys:test' });
      manager.undo();
      expect(text.toString()).toBe(`${inserted}Eins. Zwei. Drei.`);
      return returned === undefined ? undefined : doc.getCursorPos(returned)?.offset;
    };
    expect(offsetAfter('xy')).toBe(8);
    // 𝑥 has two UTF-16 code units, too.
    expect(offsetAfter('𝑥')).toBe(9);
  });

  it('M00-10d resolving a cursor on a deleted character commits what is pending, without the origin for a second time', () => {
    const [doc] = devices('Eins. Zwei. Drei.');
    const text = question(doc);
    const cursors = [0, 6].map((place) => text.getCursor(place));
    const manager = new UndoManager(doc, { mergeInterval: 0, excludeOriginPrefixes: ['sys:'] });
    text.delete(0, 12);
    doc.commit();
    const notes = doc.getMap('notes');
    doc.setNextCommitOrigin('sys:test');
    for (const [index, cursor] of cursors.entries()) {
      notes.set(`note ${String(index)}`, 1);
      if (cursor === undefined) throw new Error('no cursor');
      doc.getCursorPos(cursor);
    }
    doc.commit({ origin: 'sys:test' });
    // Undo takes back the second note, which went in without its origin, and not the deletion.
    manager.undo();
    expect(text.toString()).toBe('Drei.');
    expect(notes.toJSON()).toEqual({ 'note 0': 1 });
  });
});
