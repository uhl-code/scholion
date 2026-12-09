// ADR-0003, criterion "undo across structural commands: correct per local peer", on one device
// (M00-10c): undo and redo of the outline's commands restore exactly the state before and after
// each command, and never delete a node.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { History, type UndoResult } from './history.ts';
import type { OutlineView, SectionId, SectionView } from './outline.ts';
import {
  baseOutline,
  type Effect,
  type HistoryStep,
  historyStep,
  Names,
  nextTask,
  runIntent,
  startDevices,
} from './testing/outline-script.ts';

// At least 1,000 runs (ADR-0003), more when FC_NUM_RUNS asks for more (nightly).
const RUNS = Math.max(1000, fc.readConfigureGlobal().numRuns ?? 0);
// A run took about 18 ms on the laptop (1,000 runs 18 s, 10,000 runs 185 s); the limit leaves room
// for slower machines and for the other test files running alongside.
const TIMEOUT_MS = RUNS * 150;

/** What a user sees: the outline and the deleted sections, not the withdrawn ones. */
interface Visible {
  readonly sections: readonly SectionView[];
  readonly deleted: readonly SectionView[];
}

const visible = (view: OutlineView): Visible => ({ sections: view.sections, deleted: view.trash });

/** The command each effect comes from, as the undo result must name it. */
const COMMANDS: Record<Effect['kind'], string> = {
  created: 'outline.createSection',
  moved: 'outline.moveSection',
  trashed: 'outline.trashSection',
  restored: 'outline.restoreSection',
  wordInserted: 'outline.editTitle',
  wordsDeleted: 'outline.editTitle',
  statusSet: 'outline.setStatus',
};

function flatten(sections: readonly SectionView[]): SectionView[] {
  return sections.flatMap((section) => [section, ...flatten(section.children)]);
}

/** An undo step of the test's model: the command and the state on the other side of it. */
interface Step {
  readonly command: string;
  readonly state: Visible;
}

describe('random commands, undo and redo on one device', () => {
  it(
    'M00-10c restore exactly the state before and after each command, and never delete a node',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          baseOutline,
          // size 'max': by default fast-check keeps an array to 2 × minLength + 10 elements (12
          // here), whatever maxLength says (M00-10e).
          fc.array(historyStep, { minLength: 1, maxLength: 40, size: 'max' }),
          async (base, steps) => {
            await nextTask();
            const names = new Names();
            const { a, b, base: made } = startDevices(base, false, names);
            b.doc.free();
            const history = new History(a);
            try {
              const sections = new Set<SectionId>(made.map(({ section }) => section));
              // The title each section created here was born with.
              const born = new Map<SectionId, string>();
              const undoable: Step[] = [];
              const redoable: Step[] = [];
              let current = visible(a.view());

              const check = (): void => {
                const view = a.view();
                expect(a.problems()).toEqual([]);
                // Every section ever created is there exactly once: visible or withdrawn.
                const ids = [view.sections, view.trash, view.withdrawn]
                  .flatMap(flatten)
                  .map(({ id }) => id);
                expect(ids.toSorted()).toEqual([...sections].sort());
                // A withdrawn section is as it was born: undo took back every later command first.
                for (const section of view.withdrawn) {
                  expect(section).toEqual({
                    id: section.id,
                    title: born.get(section.id),
                    status: 'idea',
                    deletedAt: null,
                    children: [],
                  });
                }
              };

              const travel = (
                from: Step[],
                to: Step[],
                kind: 'undone' | 'redone',
                result: UndoResult,
              ): void => {
                const step = from.pop();
                if (step === undefined) {
                  expect(result).toEqual({ kind: 'nothing' });
                  expect(visible(a.view())).toEqual(current);
                  return;
                }
                expect(result).toEqual({ kind, command: step.command });
                const now = visible(a.view());
                expect(now).toEqual(step.state);
                to.push({ command: step.command, state: current });
                current = now;
              };

              const act = (next: HistoryStep): void => {
                if ('history' in next) {
                  if (next.history === 'undo') travel(undoable, redoable, 'undone', history.undo());
                  else travel(redoable, undoable, 'redone', history.redo());
                } else {
                  const version = JSON.stringify(a.doc.frontiers());
                  const effect = history.run((outline) =>
                    runIntent(outline, 'a', next.intent, names),
                  );
                  if (effect?.kind === 'created') {
                    sections.add(effect.section);
                    born.set(effect.section, effect.word);
                  }
                  if (JSON.stringify(a.doc.frontiers()) === version) {
                    // No operation (a status set to the one it had): no step, nothing changed.
                    expect(visible(a.view())).toEqual(current);
                  } else {
                    if (effect === null) throw new Error('a command that did nothing wrote');
                    undoable.push({ command: COMMANDS[effect.kind], state: current });
                    redoable.length = 0;
                    current = visible(a.view());
                  }
                }
                check();
              };

              for (const next of steps) act(next);
              // Then all the way back and forth again, to the newest state that redo reaches.
              const end = redoable[0]?.state ?? current;
              while (undoable.length > 0) act({ history: 'undo' });
              act({ history: 'undo' });
              while (redoable.length > 0) act({ history: 'redo' });
              act({ history: 'redo' });
              expect(current).toEqual(end);
            } finally {
              history.free();
              a.doc.free();
            }
          },
        ),
        { numRuns: RUNS },
      );
    },
    TIMEOUT_MS,
  );
});
