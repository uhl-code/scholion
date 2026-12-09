// What the experiments before M00-10a and M00-10c found about undo on two devices, and what the
// property of M00-10e found on top, one case each (ADR-0003).
import { afterEach, describe, expect, it } from 'vitest';
import { History } from './history.ts';
import type { Outline, SectionId } from './outline.ts';
import { type BaseSection, Names, startDevices, syncInto } from './testing/outline-script.ts';

const opened: { free(): void }[] = [];
afterEach(() => {
  for (const item of opened.splice(0).reverse()) item.free();
});

interface Two {
  readonly a: Outline;
  readonly b: Outline;
  readonly ha: History;
  readonly hb: History;
  readonly ids: SectionId[];
}

/** A base outline on two devices with an undo stack each; `swap` swaps their peer IDs. */
function twoDevices(base: readonly BaseSection[], swap = false): Two {
  const { a, b } = startDevices(base, swap, new Names());
  opened.push(a.doc, b.doc);
  const ha = new History(a);
  const hb = new History(b);
  opened.push(ha, hb);
  return { a, b, ha, hb, ids: a.sections() };
}

/** A sync into `to`, and what the command layer does after every import. */
function receive(to: Outline, from: Outline): ReturnType<Outline['rescueStranded']> {
  syncInto(to, from);
  return to.rescueStranded();
}

function exchange(a: Outline, b: Outline): void {
  receive(b, a);
  receive(a, b);
  expect(b.view()).toEqual(a.view());
  expect(a.problems()).toEqual([]);
}

const one: BaseSection[] = [{ parent: 0, words: 1 }];
const [x, y, z] = ['sec-0000000x', 'sec-0000000y', 'sec-0000000z'] as const;

describe('sections another device put into a section whose creation is undone', () => {
  it('M00-10e are moved out to where that section was born, and the trash view shows it when the other device wrote into it', () => {
    const { a, b, ha, hb, ids } = twoDevices(one);
    const [p] = ids as [SectionId];
    ha.run((o) => {
      o.createSection(x, { parent: p, index: 0 }, 'X');
    });
    receive(b, a);
    hb.run((o) => {
      o.createSection(y, { parent: x, index: 0 }, 'Y');
    });
    hb.run((o) => {
      o.insertWord(x, 0, 'b1');
    });
    receive(a, b);

    expect(ha.undo()).toEqual({ kind: 'undone', command: 'outline.createSection' });
    expect(a.withdrawn()).toEqual([x]);
    expect(a.children(x)).toEqual([y]);
    expect(a.rescueStranded()).toEqual([{ section: y, from: x, to: p }]);
    expect(a.children(p)).toEqual([y]);
    // The other device's word keeps the withdrawn section in the trash view.
    expect(a.shownInTrash()).toEqual([x]);
    exchange(a, b);
    expect(b.children(p)).toEqual([y]);

    // Redo puts the section back; the rescued one stays where it is now.
    expect(ha.redo()).toEqual({ kind: 'redone', command: 'outline.createSection' });
    expect(a.children(p).toSorted()).toEqual([x, y].sort());
    expect(a.children(x)).toEqual([]);
  });

  it.each(['a', 'b'] as const)(
    'M00-10e are moved out when they arrive with a sync after the undo, on whichever device gets them first (here: %s)',
    (first) => {
      const { a, b, ha, hb, ids } = twoDevices(one);
      const [p] = ids as [SectionId];
      ha.run((o) => {
        o.createSection(x, { parent: p, index: 0 }, 'X');
      });
      receive(b, a);
      ha.undo();
      // B has not seen the undo yet.
      hb.run((o) => {
        o.createSection(z, { parent: x, index: 0 }, 'Z');
      });
      const rescued = first === 'a' ? receive(a, b) : receive(b, a);
      expect(rescued).toEqual([{ section: z, from: x, to: p }]);
      exchange(a, b);
      expect(a.children(p)).toEqual([z]);
      expect(a.withdrawn()).toEqual([x]);
      // Z is B's: X itself is as it was born and stays hidden.
      expect(a.shownInTrash()).toEqual([]);
    },
  );

  it('M00-10e can no longer be withdrawn by the device that made them: Loro counts the rescue as a later move', () => {
    const { a, b, ha, hb, ids } = twoDevices(one);
    const [p] = ids as [SectionId];
    ha.run((o) => {
      o.createSection(x, { parent: p, index: 0 }, 'X');
    });
    receive(b, a);
    hb.run((o) => {
      o.createSection(y, { parent: x, index: 0 }, 'Y');
    });
    receive(a, b);
    ha.undo();
    a.rescueStranded();
    receive(b, a);
    expect(hb.undo()).toEqual({ kind: 'nothing' });
    expect(b.children(p)).toEqual([y]);
  });
});

describe('undo after the other device decided', () => {
  it('M00-10e leaves a later move and a later status of the other device: there is nothing to undo', () => {
    const { a, b, ha, hb, ids } = twoDevices([
      { parent: 0, words: 1 },
      { parent: 1, words: 1 },
    ]);
    const [s, t] = ids as [SectionId, SectionId];
    ha.run((o) => {
      o.moveSection(s, { parent: t, index: 0 });
    });
    ha.run((o) => {
      o.setStatus(t, 'drafted');
    });
    receive(b, a);
    hb.run((o) => {
      o.moveSection(s, { parent: null, index: 0 });
    });
    hb.run((o) => {
      o.setStatus(t, 'revised');
    });
    receive(a, b);
    expect(ha.undo()).toEqual({ kind: 'nothing' });
    expect(a.sections()).toEqual([s, t]);
    expect(a.status(t)).toBe('revised');
  });

  it('M00-10e undoes a move all the same when the other device’s later move of the section would close a cycle and Loro drops it', () => {
    const { a, b, ha, hb, ids } = twoDevices(
      [0, 1, 2].map((index) => ({ parent: index, words: 1 })),
    );
    const [p, q, r] = ids as [SectionId, SectionId, SectionId];
    ha.run((o) => {
      o.moveSection(p, { parent: q, index: 0 });
    });
    receive(b, a);
    // B types first, so that its move comes after A's next one in Loro's order (Lamport time).
    hb.run((o) => {
      o.insertWord(q, 0, 'b1');
    });
    hb.run((o) => {
      o.moveSection(p, { parent: r, index: 0 });
    });
    ha.run((o) => {
      o.moveSection(r, { parent: p, index: 0 });
    });
    exchange(a, b);
    // B moved P after it had seen A's move, but into R, which A has put into P meanwhile.
    expect(a.children(q)).toEqual([p]);
    expect(a.children(p)).toEqual([r]);
    expect(a.lastMove(p)?.peer).toBe(a.doc.peerIdStr);

    expect(ha.undo()).toEqual({ kind: 'undone', command: 'outline.moveSection' });
    expect(ha.undo()).toEqual({ kind: 'undone', command: 'outline.moveSection' });
    expect(a.sections()).toEqual([p, q, r]);
  });

  it('M00-10e takes away only the spaces when undoing the insertion of a word the other device has deleted since', () => {
    const { a, b, ha, hb, ids } = twoDevices(one);
    const [s] = ids as [SectionId];
    expect(a.title(s)).toBe(' o1 ');
    ha.run((o) => {
      o.insertWord(s, 0, 'a1');
    });
    receive(b, a);
    hb.run((o) => o.deleteWords(s, 0, 1));
    receive(a, b);
    expect(a.title(s)).toBe('   o1 ');

    expect(ha.undo()).toEqual({ kind: 'undone', command: 'outline.editTitle' });
    expect(a.title(s)).toBe(' o1 ');
  });

  it.each([false, true])(
    'M00-10e puts a section whose move won over a concurrent one back where it was, not where the other device moved it (peers swapped: %s)',
    (swap) => {
      const { a, b, ha, hb, ids } = twoDevices(
        [0, 1, 2].map((index) => ({ parent: index, words: 1 })),
        swap,
      );
      const [s, t, u] = ids as [SectionId, SectionId, SectionId];
      ha.run((o) => {
        o.moveSection(s, { parent: t, index: 0 });
      });
      hb.run((o) => {
        o.moveSection(s, { parent: u, index: 0 });
      });
      exchange(a, b);
      const winner = a.children(t).includes(s)
        ? { outline: a, history: ha }
        : { outline: b, history: hb };
      expect(winner.history.undo()).toEqual({ kind: 'undone', command: 'outline.moveSection' });
      exchange(a, b);
      expect(a.sections()).toEqual([s, t, u]);
    },
  );

  it.each([false, true])(
    'M00-10e shows the other device’s status when undoing one that won over it (peers swapped: %s)',
    (swap) => {
      const { a, b, ha, hb, ids } = twoDevices(one, swap);
      const [s] = ids as [SectionId];
      ha.run((o) => {
        o.setStatus(s, 'drafted');
      });
      hb.run((o) => {
        o.setStatus(s, 'revised');
      });
      exchange(a, b);
      const [winner, loser] = a.status(s) === 'drafted' ? [ha, 'revised'] : [hb, 'drafted'];
      expect(winner.undo()).toEqual({ kind: 'undone', command: 'outline.setStatus' });
      exchange(a, b);
      expect(a.status(s)).toBe(loser);
    },
  );

  it('M00-10e brings back words the other device deleted at the same time, and twice when both devices undo', () => {
    const { a, b, ha, hb, ids } = twoDevices([{ parent: 0, words: 2 }]);
    const [s] = ids as [SectionId];
    ha.run((o) => o.deleteWords(s, 1, 1));
    hb.run((o) => o.deleteWords(s, 1, 1));
    exchange(a, b);
    expect(a.title(s).match(/o\d+/g)).toEqual(['o1']);

    expect(ha.undo()).toEqual({ kind: 'undone', command: 'outline.editTitle' });
    expect(a.title(s).match(/o\d+/g)).toEqual(['o1', 'o2']);
    expect(hb.undo()).toEqual({ kind: 'undone', command: 'outline.editTitle' });
    exchange(a, b);
    // Each device restores the characters it deleted, as new ones, side by side: `o2o2`.
    expect(a.title(s).match(/o\d+/g)).toEqual(['o1', 'o2', 'o2']);
  });
});

describe('steps the history passes over because they change nothing', () => {
  it('M00-10e a step that a rescue left without effect: Loro performs it, writes nothing and reports it', () => {
    const { a, b, ha, hb, ids } = twoDevices(one);
    const [s] = ids as [SectionId];
    ha.run((o) => {
      o.createSection(x, { parent: null, index: 1 }, 'X');
    });
    receive(b, a);
    hb.run((o) => {
      o.moveSection(s, { parent: x, index: 0 });
    });
    // A undoes before it sees the move; B rescues S when the undo arrives.
    ha.undo();
    expect(receive(b, a)).toEqual([{ section: s, from: x, to: null }]);
    expect(hb.undo()).toEqual({ kind: 'nothing' });
    expect(b.sections()).toEqual([s]);
  });

  it('M00-10e a step whose operations change nothing: Loro deletes `deletedAt` where the other device has deleted it since', () => {
    const { a, b, ha, hb, ids } = twoDevices(one);
    const [s] = ids as [SectionId];
    hb.run((o) => {
      o.trashSection(s, '2026-12-09T12:00:00.000Z');
    });
    receive(a, b);
    ha.run((o) => {
      o.restoreSection(s, { parent: null, index: 0 });
    });
    hb.undo();
    receive(a, b);
    expect(ha.undo()).toEqual({ kind: 'nothing' });
    expect(a.sections()).toEqual([s]);
  });
});

describe('the place of a section alone says whether it is deleted', () => {
  it.each([false, true])(
    'M00-10e redo can move a section to the trash without dating it, and it is deleted all the same (peers swapped: %s)',
    (swap) => {
      const { a, b, ha, hb, ids } = twoDevices(one, swap);
      const [s] = ids as [SectionId];
      hb.run((o) => {
        o.trashSection(s, '2026-12-09T12:00:00.000Z');
      });
      exchange(a, b);
      ha.run((o) => {
        o.restoreSection(s, { parent: null, index: 0 });
      });
      expect(hb.undo()).toEqual({ kind: 'undone', command: 'outline.trashSection' });
      receive(b, a);
      expect(hb.redo()).toEqual({ kind: 'redone', command: 'outline.trashSection' });
      // Born under the trash node, as before M00-10e, it would now count as withdrawn and, as it
      // was born, vanish from the trash view too.
      expect(b.view().trash).toEqual([expect.objectContaining({ id: s, deletedAt: null })]);
      expect(b.shownInTrash()).toEqual([s]);
      expect(b.withdrawn()).toEqual([]);
    },
  );
});
