import { LoroDoc, UndoManager } from 'loro-crdt';
import { afterEach, describe, expect, it } from 'vitest';
import { History, MERGE_INTERVAL_MS } from './history.ts';
import { Outline, SYSTEM_ORIGIN } from './outline.ts';
import { Names, startDevices, syncInto } from './testing/outline-script.ts';

const opened: { free(): void }[] = [];
afterEach(() => {
  for (const item of opened.splice(0).reverse()) item.free();
});

const [x, y, z] = ['sec-0000000x', 'sec-0000000y', 'sec-0000000z'] as const;

/** An empty outline on one device; its peer ID is fixed so that runs repeat. */
function emptyOutline(): Outline {
  const doc = new LoroDoc();
  doc.setPeerId(1n);
  opened.push(doc);
  return Outline.create(doc);
}

function historyOf(outline: Outline): History {
  const history = new History(outline);
  opened.push(history);
  return history;
}

describe('the undo stack of the spike', () => {
  it('M00-10c merges a commit made right after a group into it, so every command opens a group of its own', () => {
    // Without a group of its own, a command made within the merge interval of the one before is
    // undone together with it.
    const bare = emptyOutline();
    const manager = new UndoManager(bare.doc, { mergeInterval: MERGE_INTERVAL_MS });
    opened.push(manager);
    manager.groupStart();
    bare.createSection(x, { parent: null, index: 0 }, 'X');
    manager.groupEnd();
    bare.setStatus(x, 'drafted');
    manager.undo();
    expect(bare.sections()).toEqual([]);

    const outline = emptyOutline();
    const history = historyOf(outline);
    history.run((o) => {
      o.createSection(x, { parent: null, index: 0 }, 'X');
    });
    history.run((o) => {
      o.setStatus(x, 'drafted');
    });
    expect(history.undo()).toEqual({ kind: 'undone', command: 'outline.setStatus' });
    expect(outline.sections()).toEqual([x]);
    expect(outline.status(x)).toBe('idea');
  });

  it('M00-10c undoing "create section" moves it back to the trash instead of deleting it, and redo puts it back in its place', () => {
    const outline = emptyOutline();
    const history = historyOf(outline);
    history.run((o) => {
      o.createSection(x, { parent: null, index: 0 }, 'X');
    });
    history.run((o) => {
      o.createSection(y, { parent: null, index: 1 }, 'Y');
    });
    history.run((o) => {
      o.createSection(z, { parent: x, index: 0 }, 'Z');
    });
    history.run((o) => {
      o.moveSection(y, { parent: null, index: 0 });
    });

    expect(history.undo()).toEqual({ kind: 'undone', command: 'outline.moveSection' });
    expect(history.undo()).toEqual({ kind: 'undone', command: 'outline.createSection' });
    expect(outline.sections()).toEqual([x, y]);
    // Withdrawn, not deleted: under the trash node, without deletedAt, and no node is gone.
    expect(outline.withdrawn()).toEqual([z]);
    expect(outline.deleted()).toEqual([]);
    expect(outline.problems()).toEqual([]);

    expect(history.redo()).toEqual({ kind: 'redone', command: 'outline.createSection' });
    expect(outline.children(x)).toEqual([z]);
    expect(outline.withdrawn()).toEqual([]);
    expect(history.redo()).toEqual({ kind: 'redone', command: 'outline.moveSection' });
    expect(outline.sections()).toEqual([y, x, z]);
  });

  it('M00-10c says when there is nothing to undo or redo, as a result and not as an error', () => {
    const outline = emptyOutline();
    const history = historyOf(outline);
    expect(history.undo()).toEqual({ kind: 'nothing' });
    expect(history.redo()).toEqual({ kind: 'nothing' });
    history.run((o) => {
      o.createSection(x, { parent: null, index: 0 }, 'X');
    });
    expect(history.redo()).toEqual({ kind: 'nothing' });
    expect(history.undo()).toEqual({ kind: 'undone', command: 'outline.createSection' });
    expect(history.undo()).toEqual({ kind: 'nothing' });
  });

  it('M00-10c a commit with a system origin is no undo step and keeps what redo can bring back', () => {
    // M00-10e moves another device's sections out of a withdrawn one this way.
    const outline = emptyOutline();
    const history = historyOf(outline);
    history.run((o) => {
      o.createSection(x, { parent: null, index: 0 }, 'X');
    });
    history.undo();
    outline.doc.getMap('meta').set('note', 'written by the app');
    outline.doc.commit({ origin: `${SYSTEM_ORIGIN}test.note` });
    expect(history.redo()).toEqual({ kind: 'redone', command: 'outline.createSection' });
    expect(history.undo()).toEqual({ kind: 'undone', command: 'outline.createSection' });
    expect(history.undo()).toEqual({ kind: 'nothing' });
    expect(outline.doc.getMap('meta').get('note')).toBe('written by the app');
  });

  it('M00-10c a command that writes nothing is no undo step', () => {
    const outline = emptyOutline();
    const history = historyOf(outline);
    history.run((o) => {
      o.createSection(x, { parent: null, index: 0 }, 'X');
    });
    const version = JSON.stringify(outline.doc.frontiers());
    // A new section's status is "idea" already.
    history.run((o) => {
      o.setStatus(x, 'idea');
    });
    expect(JSON.stringify(outline.doc.frontiers())).toBe(version);
    expect(history.undo()).toEqual({ kind: 'undone', command: 'outline.createSection' });
  });

  it('M00-10c names a step after the first command in it', () => {
    const outline = emptyOutline();
    const history = historyOf(outline);
    history.run((o) => {
      o.createSection(x, { parent: null, index: 0 }, 'X');
      o.setStatus(x, 'drafted');
    });
    expect(history.undo()).toEqual({ kind: 'undone', command: 'outline.createSection' });
    expect(outline.sections()).toEqual([]);
    expect(history.redo()).toEqual({ kind: 'redone', command: 'outline.createSection' });
    expect(outline.status(x)).toBe('drafted');
  });
});

describe('undoing "create section" after another device wrote into it', () => {
  it('M00-10c keeps what the other device wrote: the section goes back to the trash with it', () => {
    const { a, b } = startDevices([{ parent: 0, words: 1 }], false, new Names());
    opened.push(a.doc, b.doc);
    const history = historyOf(a);
    history.run((o) => {
      o.createSection(x, { parent: null, index: 0 }, 'X');
    });
    syncInto(b, a);
    b.insertWord(x, 0, 'b1');
    b.createSection(y, { parent: x, index: 0 }, 'Y');
    syncInto(a, b);

    expect(history.undo()).toEqual({ kind: 'undone', command: 'outline.createSection' });
    expect(a.withdrawn()).toEqual([x]);
    expect(a.title(x)).toContain('b1');
    // The other device's section went with it; M00-10e moves it back out.
    expect(a.children(x)).toEqual([y]);
    expect(a.problems()).toEqual([]);
  });
});
