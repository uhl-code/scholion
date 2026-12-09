// What Loro's cursors do as sentence anchors, one finding at a time (M00-10d, ADR-0003); the
// property in anchors.prop.test.ts tries them together on two devices.
import { Cursor, LoroDoc, type LoroText, UndoManager } from 'loro-crdt';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Anchors, LEDGER_ORIGIN, resolveCursor, type SentenceId } from './anchors.ts';
import { History } from './history.ts';
import { SYSTEM_ORIGIN } from './outline-types.ts';
import { quietLoro } from './testing/anchor-oracle.ts';

const opened: { free(): void }[] = [];
afterEach(() => {
  for (const item of opened.splice(0).reverse()) item.free();
});

const SENTENCES = 'Erster Satz. Zweiter Satz. Dritter Satz.';
const second = SENTENCES.indexOf('Zweiter');
const third = SENTENCES.indexOf('Dritter');
const [s1, s2, s3] = ['snt-00000001', 'snt-00000002', 'snt-00000003'] as const;

interface Block {
  readonly doc: LoroDoc;
  readonly text: LoroText;
  readonly anchors: Anchors;
}

function block(content = SENTENCES): Block {
  const doc = new LoroDoc();
  doc.setPeerId(1n);
  opened.push(doc);
  const text = doc.getText('text');
  text.insert(0, content);
  doc.commit({ origin: 'cmd:text.insert' });
  return { doc, text, anchors: new Anchors(doc, text) };
}

function anchor(b: Block, id: SentenceId, offset: number): Uint8Array {
  const written = b.anchors.set(id, offset);
  b.doc.commit({ origin: LEDGER_ORIGIN });
  if (written === undefined) throw new Error(`no anchor at ${String(offset)}`);
  return written.bytes;
}

/** The text from where the anchor resolves to, a few characters of it. */
function at(b: Block, id: SentenceId): string {
  const resolved = b.anchors.resolve(id);
  if (resolved === undefined) return '(unresolved)';
  return b.text.toString().slice(resolved.offset, resolved.offset + 7);
}

function historyOf(b: Block, carry: boolean): History<Block> {
  const history = new History(b, carry ? b.anchors : undefined);
  opened.push(history);
  return history;
}

/** Deletes `length` characters at `index` as one command. */
function remove(history: History<Block>, index: number, length: number): void {
  history.run(({ doc, text }) => {
    text.delete(index, length);
    doc.commit({ origin: 'cmd:text.delete' });
  });
}

function insert(history: History<Block>, index: number, content: string): void {
  history.run(({ doc, text }) => {
    text.insert(index, content);
    doc.commit({ origin: 'cmd:text.insert' });
  });
}

describe('sentence anchors with Loro cursors', () => {
  it('M00-10d resolves an anchor whose character is deleted to its former place, with a cursor on the living character there', () => {
    const b = block();
    anchor(b, s2, second);
    b.text.insert(0, 'Vorab. ');
    b.text.delete(second + 7, 'Zweiter Satz. '.length);
    b.doc.commit();
    const resolved = b.anchors.resolve(s2);
    expect(resolved?.dead).toBe(true);
    expect(at(b, s2)).toBe('Dritter');
    if (resolved?.update === undefined) throw new Error('no update');
    expect(resolveCursor(b.doc, resolved.update)).toEqual({
      offset: resolved.offset,
      dead: false,
      update: undefined,
    });
  });

  it('M00-10d after undoing a deletion, an anchor the undo stack does not carry points at the end of the restored text', () => {
    const b = block();
    anchor(b, s2, second);
    const history = historyOf(b, false);
    remove(history, second, third - second);
    expect(history.undo()).toEqual({ kind: 'undone', command: 'text.delete' });
    expect(b.text.toString()).toBe(SENTENCES);
    // The restored characters are new ones; the anchor's character stays deleted.
    expect(b.anchors.resolve(s2)?.dead).toBe(true);
    expect(at(b, s2)).toBe('Dritter');
  });

  it('M00-10d the undo stack moves a cursor by the place at which it was made, so a stored anchor with text added in front of it since comes back in the wrong place', () => {
    const b = block();
    const stored = anchor(b, s2, second);
    let returned: Uint8Array | undefined;
    const manager = new UndoManager(b.doc, {
      mergeInterval: 0,
      onPush: () => ({ value: null, cursors: [Cursor.decode(stored)] }),
      onPop: (_isUndo, { cursors }) => {
        returned = cursors[0]?.encode();
      },
    });
    opened.push(manager);
    b.text.insert(0, 'Vorab. ');
    b.doc.commit();
    b.text.delete(second + 7, third - second);
    b.doc.commit();
    manager.undo();
    expect(b.text.toString()).toBe(`Vorab. ${SENTENCES}`);
    if (returned === undefined) throw new Error('no cursor');
    // Where the anchor was made, 7 characters before the restored sentence.
    expect(resolveCursor(b.doc, returned)?.offset).toBe(second);
  });

  it('M00-10d with fresh cursors carried, an anchor comes back to the restored character after undo, and after redo to its former place', () => {
    const b = block();
    anchor(b, s1, 0);
    anchor(b, s2, second);
    anchor(b, s3, third);
    const history = historyOf(b, true);
    insert(history, 0, 'Vorab. ');
    remove(history, second + 7, third - second);
    expect(at(b, s2)).toBe('Dritter');
    expect(history.undo()).toEqual({ kind: 'undone', command: 'text.delete' });
    expect(
      b.anchors
        .takeGiven()
        .filter(({ written }) => written !== undefined)
        .map(({ id }) => id),
    ).toEqual([s2]);
    expect([at(b, s1), at(b, s2), at(b, s3)]).toEqual(['Erster ', 'Zweiter', 'Dritter']);
    expect(b.anchors.resolve(s2)?.dead).toBe(false);
    expect(history.redo()).toEqual({ kind: 'redone', command: 'text.delete' });
    expect(at(b, s2)).toBe('Dritter');
    expect(history.undo()).toEqual({ kind: 'undone', command: 'text.delete' });
    expect(at(b, s2)).toBe('Zweiter');
  });

  it('M00-10d Loro moves a carried cursor one place too far for each character outside the BMP inserted in front of it since the step, so the carrier finds the sentence’s first characters nearby', () => {
    const b = block();
    const fresh = b.text.getCursor(second)?.encode() ?? new Uint8Array();
    let returned: Uint8Array | undefined;
    const manager = new UndoManager(b.doc, {
      mergeInterval: 0,
      excludeOriginPrefixes: [SYSTEM_ORIGIN],
      onPush: () => ({ value: null, cursors: [Cursor.decode(fresh)] }),
      onPop: (_isUndo, { cursors }) => {
        returned = cursors[0]?.encode();
      },
    });
    opened.push(manager);
    b.text.delete(second, third - second);
    b.doc.commit();
    // A change the step does not hold: another device's, or the ledger's own.
    b.text.insert(0, '𝑥');
    b.doc.commit({ origin: LEDGER_ORIGIN });
    manager.undo();
    expect(b.text.toString()).toBe(`𝑥${SENTENCES}`);
    if (returned === undefined) throw new Error('no cursor');
    // 𝑥 takes two UTF-16 code units; the cursor moved by three.
    expect(resolveCursor(b.doc, returned)?.offset).toBe(second + 3);

    const c = block();
    anchor(c, s2, second);
    const history = historyOf(c, true);
    remove(history, second, third - second);
    c.text.insert(0, '𝑥𝑦');
    c.doc.commit({ origin: LEDGER_ORIGIN });
    history.undo();
    expect(at(c, s2)).toBe('Zweiter');
    expect(c.anchors.takeGiven().map(({ corrected }) => corrected)).toEqual([true]);
  });

  it('M00-10d an anchor re-anchored after the deletion comes back to the restored character too', () => {
    const b = block();
    anchor(b, s2, second);
    const history = historyOf(b, true);
    remove(history, second, third - second);
    const moved = b.anchors.reanchor(s2);
    b.doc.commit({ origin: LEDGER_ORIGIN });
    expect(moved?.offset).toBe(second);
    expect(b.anchors.resolve(s2)?.dead).toBe(false);
    history.undo();
    expect(at(b, s2)).toBe('Zweiter');
  });

  it('M00-10d Loro 1.20.0 commits what is pending when it resolves a cursor on a deleted character, with the origin set for the next commit only once, so the undo stack takes a later write for a step; the ledger sets the origin before every write', () => {
    const b = block();
    anchor(b, s1, 0);
    anchor(b, s2, second);
    const history = historyOf(b, false);
    remove(history, 0, third);
    const notes = b.doc.getMap('notes');
    b.doc.setNextCommitOrigin(LEDGER_ORIGIN);
    notes.set('first', 1);
    expect(b.anchors.resolve(s1)?.dead).toBe(true);
    notes.set('second', 2);
    expect(b.anchors.resolve(s2)?.dead).toBe(true);
    b.doc.commit({ origin: LEDGER_ORIGIN });
    // The undo takes back the second write, not the deletion.
    history.undo();
    expect(b.text.toString()).toBe('Dritter Satz.');
    expect(notes.toJSON()).toEqual({ first: 1 });
    // Re-anchoring resolves each dead anchor after the write before it; the writes stay off the
    // stack.
    expect([s1, s2].map((id) => b.anchors.reanchor(id)?.offset)).toEqual([0, 0]);
    b.doc.commit({ origin: LEDGER_ORIGIN });
    history.undo();
    expect(b.text.toString()).toBe(SENTENCES);
  });

  it('M00-10d a carried anchor whose character lives keeps it', () => {
    const b = block();
    anchor(b, s3, third);
    const before = b.anchors.bytes(s3);
    const history = historyOf(b, true);
    remove(history, 0, second);
    history.undo();
    expect(b.anchors.takeGiven()).toEqual([
      { id: s3, was: before, head: 'Drit', written: undefined, corrected: false },
    ]);
    expect(b.anchors.bytes(s3)).toEqual(before);
    expect(at(b, s3)).toBe('Dritter');
  });

  it('M00-10d marks do not move anchors', () => {
    const b = block();
    b.doc.configTextStyle({ em: { expand: 'after' } });
    anchor(b, s3, third);
    b.text.mark({ start: second - 2, end: third + 3 }, 'em', true);
    b.doc.commit();
    expect(at(b, s3)).toBe('Dritter');
    b.text.unmark({ start: 0, end: third + 1 }, 'em');
    b.doc.commit();
    expect(at(b, s3)).toBe('Dritter');
  });

  it('M00-10d counts offsets in UTF-16 code units, makes no cursor inside a surrogate pair, and binds a cursor at the end to no character', () => {
    const b = block('a𝑥b');
    expect(b.text.length).toBe(4);
    expect(b.text.getCursor(2)).toBeUndefined();
    expect(b.anchors.set(s1, 2)).toBeUndefined();
    anchor(b, s2, 3);
    expect(at(b, s2)).toBe('b');
    const end = b.text.getCursor(4);
    expect(end?.pos()).toBeUndefined();
    const bytes = end?.encode() ?? new Uint8Array();
    end?.free();
    b.text.insert(4, 'cd');
    b.doc.commit();
    expect(resolveCursor(b.doc, bytes)?.offset).toBe(6);
    // The anchors of the ledger never sit at the end: there is no sentence there.
    expect(b.anchors.set(s3, 6)).toBeUndefined();
  });

  it('M00-10d a snapshot keeps dead anchors resolvable; a shallow snapshot drops them, and only re-anchored ones resolve', () => {
    const b = block();
    anchor(b, s1, 0);
    anchor(b, s2, second);
    anchor(b, s3, third);
    b.text.delete(second, third - second);
    b.text.delete(b.text.length - 1, 1);
    b.doc.commit();
    const full = LoroDoc.fromSnapshot(b.doc.export({ mode: 'snapshot' }));
    opened.push(full);
    expect(new Anchors(full, full.getText('text')).resolve(s2)?.dead).toBe(true);

    const shallowOf = (doc: LoroDoc): Anchors => {
      const shallow = LoroDoc.fromSnapshot(
        doc.export({ mode: 'shallow-snapshot', frontiers: doc.oplogFrontiers() }),
      );
      opened.push(shallow);
      return new Anchors(shallow, shallow.getText('text'));
    };
    const messages = quietLoro();
    try {
      const dropped = shallowOf(b.doc);
      expect(dropped.resolve(s1)).toEqual({ offset: 0, dead: false, update: undefined });
      expect(dropped.resolve(s2)).toBeUndefined();
      expect(messages()).toEqual([expect.stringMatching(/history is cleared/)]);
    } finally {
      vi.restoreAllMocks();
    }

    expect(b.anchors.prepareShallow().map(({ id }) => id)).toEqual([s2]);
    b.doc.commit({ origin: LEDGER_ORIGIN });
    const kept = shallowOf(b.doc);
    expect(kept.resolve(s2)).toEqual({ offset: second, dead: false, update: undefined });
    expect(kept.resolve(s3)).toEqual({ offset: second, dead: false, update: undefined });
  });

  it('M00-10d in a shallow snapshot, Loro 1.20.0 returns nothing for an anchor whose character was deleted, but panics when the last operation before the snapshot deleted it, and the document stays broken', () => {
    const b = block();
    const dot = anchor(b, s1, SENTENCES.length - 1);
    const pair = anchor(b, s2, second);
    b.text.delete(second, 2);
    b.doc.commit();
    // The last operation: the snapshot's frontier.
    b.text.delete(SENTENCES.length - 3, 1);
    b.doc.commit();
    const messages = quietLoro();
    try {
      const shallow = LoroDoc.fromSnapshot(
        b.doc.export({ mode: 'shallow-snapshot', frontiers: b.doc.oplogFrontiers() }),
      );
      expect(resolveCursor(shallow, pair)).toBeUndefined();
      expect(messages()).toEqual([expect.stringMatching(/history is cleared/)]);
      // A Rust panic (an unwrap in dag.rs) that WebAssembly turns into a trap. It leaves a lock
      // held: the next look into the history panics too. The text can still be read, but the
      // document and the cursor stay borrowed: free() fails and leaves the handle unusable, so
      // their memory is never released.
      expect(() => shallow.getCursorPos(Cursor.decode(dot))).toThrow(/unreachable/);
      expect(() => shallow.getCursorPos(Cursor.decode(pair))).toThrow(/unreachable/);
      expect(messages().slice(1)).toEqual([
        expect.stringMatching(/panicked at .*dag\.rs/),
        expect.stringMatching(/cannot recursively acquire mutex/),
      ]);
      expect(shallow.getText('text').toString()).toBe(b.text.toString());
      expect(() => {
        shallow.free();
      }).toThrow(/borrowed/);
    } finally {
      vi.restoreAllMocks();
    }
  });
});
