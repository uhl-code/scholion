// Random commands, undo, redo and syncs on two devices: invariants 2, 3 and 6 of data-model.md.
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { isId } from '../id.ts';
import type { SectionId } from '../schema/section.ts';
import {
  type Device,
  type DeviceName,
  exchange,
  nextTask,
  runStep,
  step,
  twoDevices,
} from '../testing/outline-script.ts';
import { type Outline, type Section } from './outline.ts';
import { shownInTrash } from './trash.ts';
import { outlineTree } from './trees.ts';

const all = ({ sections, trash, withdrawn }: Outline) => [...sections, ...trash, ...withdrawn];
/** Every word of a run is there once, so a letter and a number: `a7`. */
const wordsIn = (text: string): string[] => text.match(/[abo]\d+/g) ?? [];

const wordsOf = (outline: Outline): string[] =>
  all(outline).flatMap(({ title, keyStatement }) => wordsIn(`${title} ${keyStatement}`));

/** What a section may hold; a number is not among it (invariant 3). */
const FIELDS = ['id', 'kind', 'title', 'status', 'targetWords', 'keyStatement'];
const STORED = new Set([...FIELDS, 'numberingOverride', 'deleted', 'purged', 'born', 'sketch']);

/** What is wrong with the outline of a device that knows these sections. */
function problems({ doc, outline }: Device, known: ReadonlySet<SectionId>): string[] {
  const found: string[] = [];
  const sections = all(outline);
  const ids = new Set(sections.map(({ id }) => id));
  if (ids.size !== sections.length) found.push('an ID is there twice');
  for (const id of known) if (!ids.has(id)) found.push(`${id} is lost`);
  for (const id of ids) if (!isId(id, 'sec') || !known.has(id)) found.push(`${id} is not ours`);
  // Beside the sections there are the trash and the nursery.
  const tree = outlineTree(doc);
  const nodes = tree.getNodes({ withDeleted: true }).length;
  if (nodes !== sections.length + 2) found.push(`${String(nodes)} nodes, some deleted`);

  const shown = new Set(shownInTrash(doc).map(({ id }) => id));
  const check = (section: Section, isAway: boolean): void => {
    const { id, node, born, unreadable, deleted } = section;
    const data = tree.getNodeByID(node)?.data;
    if (data?.get('id') !== id) found.push(`${id} is not stored`);
    const keys = (data?.keys() ?? []).map(String);
    for (const key of keys) if (!STORED.has(key)) found.push(`${id} holds ${key}`);
    if (born === null || unreadable.length > 0) found.push(`${id} cannot be read`);
    if (deleted !== null && !isAway) found.push(`${id} has a date of its deletion`);
  };
  for (const section of outline.sections) check(section, false);
  for (const section of outline.trash) {
    check(section, section.level === 0);
    if (shown.has(section.id) !== (section.level === 0)) found.push(`${section.id} in the trash`);
  }
  for (const section of outline.withdrawn) {
    check(section, section.level === 0);
    // Nothing is left in it, and the trash shows it if it holds more than at its birth.
    const { id, level, title, keyStatement, status, born } = section;
    if (level > 0) found.push(`${id} is stranded`);
    const isAsBorn =
      wordsIn(title).join() === born?.title && keyStatement.trim() === '' && status === 'idea';
    if (shown.has(id) === isAsBorn) found.push(`${id} withdrawn, shown: ${String(!isAsBorn)}`);
  }
  return found;
}

const RUNS = fc.readConfigureGlobal().numRuns ?? 100;
/** A run takes about 15 ms. */
const TIMEOUT_MS = 5_000 + RUNS * 100;

it(
  'M01-01a whatever two devices do, undo and exchange, both end with the same outline, and no section and no word of the other is lost',
  { timeout: TIMEOUT_MS },
  async () => {
    const seen = { trash: 0, withdrawn: 0, shown: 0 };
    await fc.assert(
      fc.property(
        fc.nat(),
        fc.integer({ min: 1, max: 4 }),
        // By default fast-check makes arrays of 12 at most, whatever `maxLength` says.
        fc.array(step, { minLength: 1, maxLength: 40, size: 'max' }),
        async (seed, count, steps) => {
          await nextTask();
          const base = Array.from({ length: count }, (_, index) => `o${String(index)}`);
          const { a, b, ids } = twoDevices(base, seed);
          const devices = { a, b };
          const known = { a: new Set(ids), b: new Set(ids) };
          const written = new Map<string, DeviceName>();
          const undone = new Set<DeviceName>();
          try {
            for (const [index, next] of steps.entries()) {
              if (next.kind === 'sync') {
                for (const name of ['a', 'b'] as const) {
                  if (next.to !== name && next.to !== 'both') continue;
                  const from = name === 'a' ? 'b' : 'a';
                  devices[name].receive(devices[from]);
                  for (const id of known[from]) known[name].add(id);
                  expect(problems(devices[name], known[name])).toEqual([]);
                }
                continue;
              }
              const at = devices[next.device];
              if ('times' in next) undone.add(next.device);
              const word = `${next.device}${String(index)}`;
              runStep(at, next, word);
              const after = at.outline;
              if (!('times' in next) && wordsOf(after).includes(word))
                written.set(word, next.device);
              for (const { id } of all(after)) known[next.device].add(id);
              expect(problems(at, known[next.device])).toEqual([]);
            }
            exchange(a, b);
            const { outline } = a;
            expect(b.outline).toEqual(outline);
            expect(b.doc.toJSON()).toEqual(a.doc.toJSON());
            expect(problems(a, new Set([...known.a, ...known.b]))).toEqual([]);

            // Only undo takes a word away, and only on the device that wrote it.
            const words = wordsOf(outline);
            for (const [word, device] of written) {
              if (!undone.has(device)) expect(words).toContain(word);
            }
            for (const word of base) expect(words).toContain(word);
            seen.trash += Number(outline.trash.length > 0);
            seen.withdrawn += Number(outline.withdrawn.length > 0);
            seen.shown += Number(shownInTrash(a.doc).length > outline.trash.length);
          } finally {
            a.free();
            b.free();
          }
        },
      ),
    );
    // The runs reach what the property is about.
    expect(Math.min(seen.trash, seen.withdrawn)).toBeGreaterThan(0);
    // About one run in a hundred has a withdrawn section that another device wrote into.
    if (RUNS >= 1_000) expect(seen.shown).toBeGreaterThan(0);
  },
);
