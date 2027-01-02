// One device empties the trash, or lets 30 days pass, while the other one goes on working.
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { emptyTrash } from '../commands/index.ts';
import {
  type Device,
  type DeviceName,
  exchange,
  must,
  nextTask,
  runStep,
  step as outlineStep,
  twoDevices,
} from '../testing/outline-script.ts';
import {
  runSketchStep,
  sketchAct,
  sketchesOf,
  textOf,
  withInner,
} from '../testing/sketch-script.ts';
import type { Section } from './outline.ts';
import type { SectionId } from '../schema/section.ts';
import { shownInTrash } from './trash.ts';

const DAY = 24 * 60 * 60 * 1_000;

const device = fc.constantFrom<DeviceName>('a', 'b');
const step = fc.oneof(
  { weight: 5, arbitrary: outlineStep },
  { weight: 4, arbitrary: sketchAct },
  {
    weight: 2,
    arbitrary: fc.record({ kind: fc.constant('empty' as const), device, which: fc.nat() }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant('reopen' as const),
      device,
      days: fc.constantFrom(1, 20, 31, 400),
    }),
  },
);

/** What lies directly under the trash or the nursery, with every word in it. */
function hidden(at: Device): ReadonlyMap<Section, readonly string[]> {
  const { trash, withdrawn } = at.outline;
  const sketches = sketchesOf(at).sections;
  const found = new Map<Section, string[]>();
  let words: string[] = [];
  for (const section of [...trash, ...withdrawn]) {
    if (section.level === 0) found.set(section, (words = []));
    const blocks = (sketches.get(section.id)?.blocks ?? []).flatMap(withInner).map(textOf);
    // Every word of a run is made once, as a letter and a number: `a7`.
    words.push(
      ...(`${section.title} ${section.keyStatement} ${blocks.join(' ')}`.match(/[abo]\d+/g) ?? []),
    );
  }
  return found;
}

/** What the trash shows, with every word in it. */
function shownWords(at: Device): ReadonlyMap<SectionId, readonly string[]> {
  const shown = new Set(shownInTrash(at.doc).map(({ id }) => id));
  const found = [...hidden(at)].filter(([{ id }]) => shown.has(id));
  return new Map(found.map(([{ id }, words]) => [id, words]));
}

/** The sections of the trash, each with the one directly in the trash that it is in. */
function trashed(at: Device): ReadonlyMap<SectionId, SectionId> {
  const found = new Map<SectionId, SectionId>();
  let top: SectionId | undefined;
  for (const { id, level } of at.outline.trash) {
    if (level === 0 || top === undefined) top = id;
    found.set(id, top);
  }
  return found;
}

/** A run takes about 30 ms. */
const TIMEOUT_MS = 5_000 + (fc.readConfigureGlobal().numRuns ?? 100) * 200;

it(
  'M01-01c whatever leaves the trash on one device, no word is out of sight that was not in the trash there',
  { timeout: TIMEOUT_MS },
  async () => {
    /** Sections that left the trash, and those among them that it shows again. */
    const seen = { gone: 0, again: 0 };
    await fc.assert(
      fc.property(
        fc.nat(),
        fc.array(step, { minLength: 1, maxLength: 40, size: 'max' }),
        async (seed, steps) => {
          await nextTask();
          const { a, b } = twoDevices(['o1', 'o2', 'o3'], seed);
          const devices = { a, b };
          /** The words that the trash held when 30 days could begin: at a deletion or an opening. */
          const witnessed = new Set<string>();
          const letGo = new Set<string>();
          const left = new Set<SectionId>();
          try {
            // One by one, because a redo can delete a section and the next one empty the trash.
            const single = steps.flatMap((next): (typeof next)[] =>
              'times' in next ? Array<typeof next>(next.times).fill({ ...next, times: 1 }) : [next],
            );
            for (const [index, next] of single.entries()) {
              if (next.kind === 'sync') {
                if (next.to !== 'b') a.receive(b);
                if (next.to !== 'a') b.receive(a);
                continue;
              }
              const at = devices[next.device];
              at.time += 1_000;
              const before = shownWords(at);
              const inTrash = trashed(at);
              if (next.kind === 'empty') {
                const sections = shownInTrash(at.doc).map(({ id, words }) => ({ id, words }));
                must(at.run(emptyTrash, { sections: sections.slice(next.which % 2) }));
              } else if (next.kind === 'reopen') {
                at.reopen(at.time + next.days * DAY);
              } else if ('block' in next) {
                runSketchStep(at, next, `${next.device}${String(index)}`);
              } else {
                runStep(at, next, `${next.device}${String(index)}`);
              }
              const after = shownWords(at);
              if (next.kind === 'empty' || next.kind === 'reopen') {
                for (const [id, words] of before) {
                  if (after.has(id)) continue;
                  left.add(id);
                  for (const word of words) {
                    if (next.kind === 'empty' || witnessed.has(word)) letGo.add(word);
                  }
                }
              } else {
                // Whatever a step brings into the trash can be seen there.
                for (const [id, top] of trashed(at)) {
                  if (!inTrash.has(id)) expect([...after.keys()]).toContain(top);
                }
              }
              if (next.kind === 'trash' || next.kind === 'reopen') {
                for (const words of after.values()) for (const word of words) witnessed.add(word);
              }
            }
            exchange(a, b);
            expect(shownInTrash(b.doc)).toEqual(shownInTrash(a.doc));
            const shown = new Set(shownInTrash(a.doc).map(({ id }) => id));
            for (const [section, words] of hidden(a)) {
              if (shown.has(section.id)) {
                seen.again += Number(left.has(section.id));
                continue;
              }
              seen.gone += Number(section.purged !== null);
              const born = section.purged === null ? section.born?.title : undefined;
              expect(words.filter((word) => word !== born && !letGo.has(word))).toEqual([]);
            }
          } finally {
            a.free();
            b.free();
          }
        },
      ),
    );
    // The runs reach what the property is about.
    expect(Math.min(seen.gone, seen.again)).toBeGreaterThan(0);
  },
);
