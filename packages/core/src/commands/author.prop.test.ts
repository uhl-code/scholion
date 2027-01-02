// What the author sees: every command in the outline and in the sketches is one step of undo.
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { shownInTrash } from '../document/outline.ts';
import {
  type Device,
  nextTask,
  runStep,
  step as outlineStep,
  twoDevices,
} from '../testing/outline-script.ts';
import { plant, runSketchStep, SHAPE, sketchAct, sketchesOf } from '../testing/sketch-script.ts';

/** Everything that is shown; a new section or block that was undone is there, but hidden. */
function seenBy(at: Device): unknown {
  const { outline } = at;
  const { sections, unsorted } = sketchesOf(at);
  return {
    outline: outline.sections,
    trash: shownInTrash(outline),
    sketches: [...outline.sections, ...outline.trash].map(({ id }) => sections.get(id)),
    unsorted,
  };
}

const outlineAct = outlineStep.filter((step) => 'section' in step);
const act = fc.oneof(
  sketchAct.map((step) => ({
    step,
    run: (at: Device, word: string) => runSketchStep(at, step, word),
  })),
  outlineAct.map((step) => ({
    step,
    run: (at: Device, word: string) => {
      if ('section' in step) runStep(at, step, word);
    },
  })),
);

/** A run takes about 30 ms. */
const TIMEOUT_MS = 5_000 + (fc.readConfigureGlobal().numRuns ?? 100) * 200;

it(
  'APP-09 whatever the author does to outline and sketches, each undo shows what was there before, and each redo what came after',
  { timeout: TIMEOUT_MS },
  async () => {
    const kinds = new Set<string>();
    await fc.assert(
      fc.property(
        fc.nat(),
        fc.array(act, { minLength: 1, maxLength: 25, size: 'max' }),
        async (seed, acts) => {
          await nextTask();
          const { a, b } = twoDevices(['one', 'two'], seed);
          try {
            for (const { node } of sketchesOf(a).sections.values()) {
              if (node !== null) plant(a, node, SHAPE);
            }
            a.forget();
            const seen = [seenBy(a)];
            for (const [index, { step, run }] of acts.entries()) {
              run(a, `a${String(index)}`);
              const now = seenBy(a);
              if (JSON.stringify(now) === JSON.stringify(seen.at(-1))) continue;
              seen.push(now);
              kinds.add(step.kind);
            }
            for (const before of seen.slice(0, -1).toReversed()) {
              expect(a.undo().kind).toBe('undone');
              expect(seenBy(a)).toEqual(before);
            }
            expect(a.undo()).toEqual({ kind: 'nothing' });
            for (const after of seen.slice(1)) {
              expect(a.redo().kind).toBe('redone');
              expect(seenBy(a)).toEqual(after);
            }
            expect(a.redo()).toEqual({ kind: 'nothing' });
          } finally {
            a.free();
            b.free();
          }
        },
      ),
    );
    // Each kind of step has changed something.
    expect([...kinds].sort()).toEqual([
      ...['collapse', 'create', 'indent', 'join', 'move', 'outdent', 'remove', 'restore'],
      ...['section', 'split', 'status', 'trash', 'type', 'word'],
    ]);
  },
);
