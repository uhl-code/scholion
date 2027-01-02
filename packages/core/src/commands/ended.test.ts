// Loro brought to a real trap, and what stands in its way afterwards (M00-10d).
import { type LoroDoc, UndoManager } from 'loro-crdt';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createProject, readBrief } from '../document/index.ts';
import { openProject } from '../document/project.ts';
import { seededEnvironment } from '../testing/environment.ts';
import { must } from '../testing/outline-script.ts';
import { quietLoro, trap } from '../testing/quiet-loro.ts';
import { editBriefText } from './brief.ts';
import { CommandLayer } from './command-layer.ts';
import { command } from './command.ts';
import { brokenBy } from '../document/ended.ts';
import { renameProject } from './project.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

interface Device {
  readonly doc: LoroDoc;
  readonly layer: CommandLayer;
}

const open = (bytes: Uint8Array, seed: number): Device => {
  const doc = must(openProject(bytes, seededEnvironment(seed)));
  return { doc, layer: new CommandLayer(doc, seededEnvironment(seed + 10)) };
};
const stored = ({ doc }: Device): Uint8Array => doc.export({ mode: 'snapshot' });
const question = ({ doc }: Device): string => readBrief(doc).value.question;

function edit({ layer }: Device, at: number, remove: string, insert: string): void {
  must(layer.run(editBriefText, { field: 'question', edit: { at, remove, insert } }));
}

function receive(to: Device, from: Device): void {
  must(to.layer.receive(from.doc.export({ mode: 'update', from: to.doc.oplogVersion() })));
}

/** Eleven steps after which the next undo on the first device makes Loro panic, or does not. */
function beforeThePanic(typed: string): Device {
  const origin = createProject({ title: '', contentLang: 'de' }, seededEnvironment(3));
  const first = { doc: origin, layer: new CommandLayer(origin, seededEnvironment(4)) };
  edit(first, 0, '', 'ab');
  const a = open(stored(first), 1);
  const b = open(stored(first), 2);
  edit(a, 0, 'a', '');
  edit(b, 0, '', `c${typed}`);
  receive(a, b);
  edit(b, 1, typed, '');
  edit(a, 0, '', 'a');
  a.layer.undo();
  receive(b, a);
  receive(a, b);
  edit(a, 0, '', 'de');
  edit(b, 0, question(b), 'f');
  receive(b, a);
  receive(a, b);
  a.layer.undo();
  return a;
}

const BROKEN = { code: 'broken', isLoroBroken: false } as const;

describe('a trap in Loro', () => {
  it('M01-02b ends the document, and the project goes on from what was stored', () => {
    const fine = beforeThePanic('X');
    expect(fine.layer.undo()).toMatchObject({ kind: 'undone' });

    const messages = quietLoro();
    const a = beforeThePanic('😀');
    const bytes = stored(a);
    const said = question(a);
    expect(a.layer.undo()).toEqual({ kind: 'refused', error: BROKEN });
    expect(messages[0]).toMatch(/panicked/);

    // From here on nothing reaches the document any more, or it would trap again.
    const count = messages.length;
    const refusal = { ok: false, error: BROKEN };
    expect(a.layer.ended).toEqual(BROKEN);
    expect([a.layer.canUndo, a.layer.canRedo]).toEqual([false, false]);
    expect(a.layer.run(renameProject, { title: 'X' })).toEqual(refusal);
    expect(a.layer.receive(bytes)).toEqual(refusal);
    expect(a.layer.undo()).toEqual({ kind: 'refused', error: BROKEN });
    expect(a.layer.redo()).toEqual({ kind: 'refused', error: BROKEN });
    a.layer.free();
    expect(messages).toHaveLength(count);

    const again = open(bytes, 7);
    expect(question(again)).toBe(said);
    expect(again.layer.canUndo).toBe(false);
    edit(again, 0, '', 'neu ');
    expect(question(again)).toBe(`neu ${said}`);
    expect(again.layer.undo()).toMatchObject({ kind: 'undone' });
    expect(question(again)).toBe(said);
  });

  it('M01-02b in the middle of a command is no mistake of ours that could be taken back', () => {
    const a = open(stored(beforeThePanic('X')), 5);
    edit(a, 0, '', 'x');
    const stop = vi.fn();
    vi.spyOn(a.doc, 'subscribeLocalUpdates').mockReturnValue(stop);
    const untouched = [stop, vi.spyOn(UndoManager.prototype, 'groupEnd')];
    const commit = vi.spyOn(a.doc, 'commit').mockImplementation(() => {
      throw trap('memory access out of bounds');
    });
    const error = { code: 'broken', isLoroBroken: true };
    expect(a.layer.run(renameProject, { title: 'X' })).toEqual({ ok: false, error });
    expect(a.layer.ended).toEqual(error);
    a.layer.free();
    expect(commit).toHaveBeenCalledTimes(1);
    for (const call of untouched) expect(call).not.toHaveBeenCalled();
  });

  it.each(['subscribeLocalUpdates', 'revertTo'] as const)(
    'M01-02b in %s lets nothing on the way out touch the document again',
    (target) => {
      const a = open(stored(beforeThePanic('X')), 5);
      const stop = vi.fn();
      vi.spyOn(a.doc, 'subscribeLocalUpdates').mockReturnValue(stop);
      vi.spyOn(a.doc, target).mockImplementation(() => {
        throw trap('memory access out of bounds');
      });
      const groupEnd = vi.spyOn(UndoManager.prototype, 'groupEnd');
      const mistake = command({
        name: 'test.mistake',
        args: z.null(),
        callers: ['ui'],
        run: ({ doc }) => {
          doc.getMap('meta').set('title', 'half');
          throw new Error('a mistake');
        },
      });
      const error = { code: 'broken', isLoroBroken: true };
      expect(a.layer.run(mistake, null)).toEqual({ ok: false, error });
      expect(stop).not.toHaveBeenCalled();
      expect(groupEnd).not.toHaveBeenCalled();
    },
  );

  it('M01-02b can be met by whoever reads the document, who tells the layer', () => {
    const a = open(stored(beforeThePanic('X')), 5);
    expect(a.layer.failed(new Error('Decode error'))).toBeUndefined();
    expect(a.layer.ended).toBeUndefined();
    const error = { code: 'broken', isLoroBroken: true };
    expect(a.layer.failed(trap('memory access out of bounds'))).toEqual(error);
    // What the first one left behind says less.
    expect(a.layer.failed(trap('unreachable'))).toEqual(error);
    expect(a.layer.run(renameProject, { title: 'X' })).toEqual({ ok: false, error });
  });

  it('M01-02b that nobody told the layer about shows at the next question', () => {
    const held = new Error(
      'recursive use of an object detected which would lead to unsafe aliasing',
    );
    const calls: [name: 'canUndo' | 'canRedo' | 'free', ask: (layer: CommandLayer) => unknown][] = [
      ['canUndo', (layer) => layer.canUndo],
      ['canRedo', (layer) => layer.canRedo],
      [
        'free',
        (layer) => {
          layer.free();
          return false;
        },
      ],
    ];
    for (const [name, ask] of calls) {
      const a = open(stored(beforeThePanic('X')), 5);
      const spy = vi.spyOn(UndoManager.prototype, name).mockImplementation(() => {
        throw held;
      });
      expect(ask(a.layer)).toBe(false);
      expect(a.layer.ended).toEqual(BROKEN);
      spy.mockRestore();
    }
  });

  it('M01-02b while taking in what another device wrote is not taken for bytes that are no changes', () => {
    const a = open(stored(beforeThePanic('X')), 5);
    vi.spyOn(a.doc, 'import').mockImplementation(() => {
      throw trap('unreachable');
    });
    expect(a.layer.receive(a.doc.export({ mode: 'update' }))).toEqual({ ok: false, error: BROKEN });
  });

  it('M01-02b is known by the words of every browser, and no other error is one', () => {
    const isLoroBroken = true;
    // Chromium, Firefox and Safari.
    for (const words of ['unreachable', 'unreachable executed', 'Unreachable code should not be']) {
      expect(brokenBy(trap(words))).toEqual(BROKEN);
    }
    for (const words of ['memory access out of bounds', 'index out of bounds', 'Out of bounds']) {
      expect(brokenBy(trap(words))).toEqual({ code: 'broken', isLoroBroken });
    }
    const overflow = [
      new RangeError('Maximum call stack size exceeded'),
      Object.assign(new Error('too much recursion'), { name: 'InternalError' }),
    ];
    for (const error of overflow) expect(brokenBy(error)).toEqual({ code: 'broken', isLoroBroken });
    const held = 'recursive use of an object detected which would lead to unsafe aliasing in rust';
    expect(brokenBy(new Error(held))).toEqual(BROKEN);
    for (const error of [new Error('Decode error'), new RangeError('length'), 'text', undefined]) {
      expect(brokenBy(error)).toBeUndefined();
    }
  });
});
