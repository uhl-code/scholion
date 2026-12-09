// ADR-0003, criterion "concurrent move + edit of the same section on two peers: converges, no
// duplicate or loss", as properties of the outline that M01 builds on.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type Outline,
  type OutlineView,
  type SectionId,
  type SectionStatus,
  type SectionView,
  titleWords,
} from './outline.ts';
import {
  baseOutline,
  editIntent,
  type Effect,
  Names,
  nextTask,
  runIntent,
  startDevices,
  step,
  syncInto,
} from './testing/outline-script.ts';

// At least 1,000 runs (ADR-0003), more when FC_NUM_RUNS asks for more (nightly).
const RUNS = Math.max(1000, fc.readConfigureGlobal().numRuns ?? 0);
// A run took 4–6 ms on the laptop (1,000 runs 4.2 and 6.3 s, 10,000 runs 36 and 59 s); the limit
// leaves room for slower machines and for the other test files running alongside.
const TIMEOUT_MS = RUNS * 50;

const pick = fc.nat({ max: 999 });

function flatten(sections: readonly SectionView[]): SectionView[] {
  return sections.flatMap((section) => [section, ...flatten(section.children)]);
}

const everySection = (view: OutlineView): SectionView[] =>
  [view.sections, view.trash, view.withdrawn].flatMap(flatten);

interface Shape {
  readonly id: SectionId;
  readonly children: readonly Shape[];
}

const shapeOf = (sections: readonly SectionView[]): Shape[] =>
  sections.map(({ id, children }) => ({ id, children: shapeOf(children) }));

/** Where every section is, without what it holds. */
const structure = (view: OutlineView): Record<keyof OutlineView, Shape[]> => ({
  sections: shapeOf(view.sections),
  trash: shapeOf(view.trash),
  withdrawn: shapeOf(view.withdrawn),
});

/** What every section holds, without where it is. */
const contents = (view: OutlineView): Record<string, unknown> =>
  Object.fromEntries(
    everySection(view).map(({ id, title, status, deletedAt }) => [
      id,
      { title, status, deletedAt },
    ]),
  );

const wordsOf = (title: string): string[] => titleWords(title).map(({ word }) => word);

/** Brings both devices up to date: after it they have seen the same changes. */
function syncBoth(a: Outline, b: Outline, aFirst = true): void {
  if (aFirst) {
    syncInto(b, a);
    syncInto(a, b);
  } else {
    syncInto(a, b);
    syncInto(b, a);
  }
}

function expectConverged(a: Outline, b: Outline): OutlineView {
  const merged = a.view();
  expect(b.view()).toEqual(merged);
  expect(b.doc.toJSON()).toEqual(a.doc.toJSON());
  expect(a.problems()).toEqual([]);
  return merged;
}

describe('one section, moved on one device and edited on the other at the same time', () => {
  it(
    'M00-10a ends up once, at the place it was moved to, holding every edit',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          baseOutline,
          fc.boolean(),
          fc.record({ section: pick, parent: pick, index: pick }),
          fc.array(editIntent, { minLength: 1, maxLength: 4 }),
          fc.option(fc.record({ parent: pick, index: pick }), { nil: undefined }),
          fc.boolean(),
          async (base, swap, move, edits, secondMove, aFirst) => {
            await nextTask();
            const names = new Names();
            const { a, b } = startDevices(base, swap, names);
            try {
              const sections = a.sections();
              const section = sections[move.section % sections.length];
              if (section === undefined) throw new Error('the base has no section');
              const indexIn = (outline: Outline): number => outline.sections().indexOf(section);

              runIntent(a, 'a', { kind: 'move', ...move, section: indexIn(a) }, names);
              for (const edit of edits) runIntent(b, 'b', { ...edit, section: indexIn(b) }, names);
              if (secondMove !== undefined) {
                runIntent(b, 'b', { kind: 'move', ...secondMove, section: indexIn(b) }, names);
              }
              const moved = [structure(a.view())];
              if (secondMove !== undefined) moved.push(structure(b.view()));
              const edited = contents(b.view());

              syncBoth(a, b, aFirst);
              const merged = expectConverged(a, b);
              // One move wins whole: the outline is the one its device saw, the section in it once.
              expect(moved).toContainEqual(structure(merged));
              // The move took nothing from the section: it holds exactly what the edits left.
              expect(contents(merged)).toEqual(edited);
            } finally {
              a.doc.free();
              b.doc.free();
            }
          },
        ),
        { numRuns: RUNS },
      );
    },
    TIMEOUT_MS,
  );
});

describe('random commands on two devices with random syncs', () => {
  it(
    'M00-10a converge, keep every section once and every word that nobody deleted, in order',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          baseOutline,
          fc.boolean(),
          // size 'max': by default fast-check keeps an array to 2 × minLength + 10 elements (12
          // here), whatever maxLength says (M00-10e).
          fc.array(step, { minLength: 1, maxLength: 40, size: 'max' }),
          async (base, swap, steps) => {
            await nextTask();
            const names = new Names();
            const { a, b, base: made } = startDevices(base, swap, names);
            const devices = { a, b };
            try {
              // The test's own account of what the outline must hold.
              const words = new Map(made.map(({ section, words }) => [section, new Set(words)]));
              const deleted = new Set<string>();
              const statuses = new Map<SectionId, Set<SectionStatus>>();
              const record = (effect: Effect | null): void => {
                switch (effect?.kind) {
                  case 'created':
                    words.set(effect.section, new Set([effect.word]));
                    break;
                  case 'wordInserted':
                    words.get(effect.section)?.add(effect.word);
                    break;
                  case 'wordsDeleted':
                    for (const word of effect.words) deleted.add(word);
                    break;
                  case 'statusSet':
                    statuses.set(
                      effect.section,
                      (statuses.get(effect.section) ?? new Set()).add(effect.status),
                    );
                    break;
                  default:
                }
              };

              for (const next of steps) {
                if ('sync' in next) {
                  if (next.sync !== 'b→a') syncInto(b, a);
                  if (next.sync !== 'a→b') syncInto(a, b);
                  expect(a.problems()).toEqual([]);
                  expect(b.problems()).toEqual([]);
                } else {
                  record(runIntent(devices[next.device], next.device, next.intent, names));
                }
              }
              // Each device's order of the words it sees, before the last sync.
              const orders = [a, b].map(
                (outline) =>
                  new Map(
                    everySection(outline.view()).map(({ id, title }) => [id, wordsOf(title)]),
                  ),
              );

              syncBoth(a, b);
              const merged = everySection(expectConverged(a, b));

              // No section lost, none twice.
              expect(merged.map(({ id }) => id).sort()).toEqual([...words.keys()].sort());
              for (const { id, title, status } of merged) {
                const kept = wordsOf(title);
                const expected = [...(words.get(id) ?? [])].filter((word) => !deleted.has(word));
                expect(kept.toSorted(), id).toEqual(expected.sort());
                // Words keep the order every device saw them in.
                for (const order of orders) {
                  const seen = (order.get(id) ?? []).filter((word) => kept.includes(word));
                  expect(
                    kept.filter((word) => seen.includes(word)),
                    id,
                  ).toEqual(seen);
                }
                expect(['idea', ...(statuses.get(id) ?? [])]).toContain(status);
              }
            } finally {
              a.doc.free();
              b.doc.free();
            }
          },
        ),
        { numRuns: RUNS },
      );
    },
    TIMEOUT_MS,
  );
});
