// What Loro's undo does to text that two devices edit, found by the sentence-anchor property
// (M00-10d, ADR-0003) but independent of anchors.
import { LoroDoc, type LoroText, UndoManager } from 'loro-crdt';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { History } from './history.ts';
import { quietLoro } from './testing/anchor-oracle.ts';

/** Two devices that open the snapshot of a third one's `text`. */
function devices(
  content: string,
  styles?: Parameters<LoroDoc['configTextStyle']>[0],
): [LoroDoc, LoroDoc] {
  const origin = new LoroDoc();
  origin.setPeerId(3n);
  if (styles) origin.configTextStyle(styles);
  origin.getText('text').insert(0, content);
  origin.commit();
  const snapshot = origin.export({ mode: 'snapshot' });
  origin.free();
  return [1n, 2n].map((peer) => {
    const doc = LoroDoc.fromSnapshot(snapshot);
    doc.setPeerId(peer);
    if (styles) doc.configTextStyle(styles);
    return doc;
  }) as [LoroDoc, LoroDoc];
}

function sync(to: LoroDoc, from: LoroDoc): void {
  to.import(from.export({ mode: 'update', from: to.oplogVersion() }));
}

describe('Loro’s merging of undo steps', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('M00-11f the merge interval counts from the first change of a step, so steady typing is cut every 500 ms', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 0 });
    const [a, b] = devices('');
    const manager = new UndoManager(a, { mergeInterval: 500 });
    const text = a.getText('text');
    for (const character of 'abcdef') {
      text.insert(text.length, character);
      a.commit();
      vi.setSystemTime(Date.now() + 200);
    }
    const seen: string[] = [];
    while (manager.undo()) seen.push(text.toString());
    // Counted from the last change, one undo would take back all six.
    expect(seen).toEqual(['abc', '']);
    manager.free();
    a.free();
    b.free();
  });

  it('M00-11f another device’s change of the same text ends an undo group, one elsewhere does not', () => {
    const steps = (elsewhere: boolean): string[] => {
      const [a, b] = devices('');
      const manager = new UndoManager(a, { mergeInterval: 0 });
      const text = a.getText('text');
      const type = (character: string): void => {
        text.insert(text.length, character);
        a.commit();
      };
      manager.groupStart();
      type('a');
      type('b');
      b.getText(elsewhere ? 'other' : 'text').insert(0, '!');
      b.commit();
      sync(a, b);
      type('c');
      type('d');
      manager.groupEnd();
      const seen: string[] = [];
      while (manager.undo()) seen.push(text.toString());
      manager.free();
      a.free();
      b.free();
      return seen;
    };
    expect(steps(true)).toEqual(['']);
    expect(steps(false).length).toBe(3);
  });
});

describe('Loro’s undo of text edited on two devices', () => {
  it('M00-10d a mark that an equal mark of the other device covers changes nothing to see, so undo and redo pass over it to the step that did', () => {
    const [a, b] = devices('xyz', { em: { expand: 'after' }, strong: { expand: 'after' } });
    const [ta, tb] = [a.getText('text'), b.getText('text')];
    const history = new History({ doc: b, text: tb });
    const mark = (start: number, end: number, style: string): void => {
      history.run(({ doc, text }: { doc: LoroDoc; text: LoroText }) => {
        text.mark({ start, end }, style, true);
        doc.commit({ origin: `cmd:mark.${style}` });
      });
    };
    try {
      mark(0, 2, 'strong');
      ta.mark({ start: 1, end: 2 }, 'em', true);
      ta.delete(0, 1);
      a.commit();
      sync(b, a);
      // Device b marks what device a's mark already covers: nothing to see changes.
      const delta = tb.toDelta();
      mark(0, 1, 'em');
      expect(tb.toDelta()).toEqual(delta);
      // Until Loro 1.21.2 the first undo named this mark and changed nothing.
      expect(history.undo()).toEqual({ kind: 'undone', command: 'mark.strong' });
      expect(tb.toDelta()).toEqual([{ insert: 'y', attributes: { em: true } }, { insert: 'z' }]);
      expect(history.undo()).toEqual({ kind: 'nothing' });
      const before = b.frontiers();
      expect(history.redo()).toEqual({ kind: 'redone', command: 'mark.strong' });
      expect(tb.toDelta()).toEqual(delta);
      expect(history.redo()).toEqual({ kind: 'nothing' });
      // `doc.diff` also reports the mark that the character already had.
      expect(b.diff(before, b.frontiers(), false).map(([, diff]) => diff)).toEqual([
        { type: 'text', diff: [{ retain: 1, attributes: { em: true, strong: true } }] },
      ]);
    } finally {
      history.free();
      a.free();
      b.free();
    }
  });

  it('M00-10d Loro 1.21.3 panics in undo after the other device typed and deleted a character outside the BMP, and the document stays broken', () => {
    // With a BMP character in place of the emoji nothing happens; no cursors are involved. In
    // Loro 1.21.1 this happened without `more` too, the smallest case the anchor property found
    // (seed -686956390). Since 1.21.2 that case passes, but not the author typing one letter more.
    const run = (typed: string, more: string): string[] => {
      const [a, b] = devices('ab');
      const manager = new UndoManager(a, { mergeInterval: 0 });
      const [ta, tb] = [a.getText('text'), b.getText('text')];
      const seen: string[] = [];
      const undo = (): void => {
        manager.undo();
        seen.push(ta.toString());
      };
      try {
        ta.delete(0, 1);
        a.commit();
        tb.insert(0, `c${typed}`);
        b.commit();
        sync(a, b);
        tb.delete(1, typed.length);
        b.commit();
        if (more) {
          ta.insert(0, more);
          a.commit();
        }
        undo();
        sync(b, a);
        sync(a, b);
        ta.insert(0, 'de');
        a.commit();
        tb.splice(0, tb.length, 'f');
        b.commit();
        sync(b, a);
        sync(a, b);
        undo();
        undo();
      } catch (error) {
        seen.push(String(error));
        // Broken: reading and exporting still work, but a local change traps in its commit (and is
        // in the text all the same), undo and redo refuse, and neither the manager nor the
        // document can be freed.
        expect(ta.toString()).toBe('f');
        expect(a.export({ mode: 'snapshot' }).length).toBeGreaterThan(0);
        expect(() => {
          ta.insert(0, 'g');
          a.commit();
        }).toThrow(/unreachable/);
        expect(ta.toString()).toBe('gf');
        expect(() => manager.undo()).toThrow(/recursive use/);
        expect(() => {
          a.free();
        }).toThrow(/borrowed/);
        b.free();
        return seen;
      }
      manager.free();
      a.free();
      b.free();
      return seen;
    };
    expect(run('X', '')).toEqual(['acXb', 'f', 'f']);
    // The last undo brings back the `a` deleted first.
    expect(run('X', 'a')).toEqual(['cXb', 'f', 'af']);
    const messages = quietLoro();
    try {
      expect(run('😀', '')).toEqual(['ac😀b', 'f', 'f']);
      expect(messages()).toEqual([]);
      expect(run('😀', 'a')).toEqual(['c😀b', 'f', 'RuntimeError: unreachable']);
      expect(messages()).toEqual([
        expect.stringMatching(/panicked at .*string_slice\.rs/),
        // The commit after it: the undo manager's state is still borrowed.
        expect.stringMatching(/panicked at .*undo\.rs.*\n.*RefCell already borrowed/),
      ]);
    } finally {
      vi.restoreAllMocks();
    }
  });
});
