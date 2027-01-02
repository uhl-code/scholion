// Random commands, undo, redo and syncs on two devices: invariants 1 and 2 of data-model.md.
import * as fc from 'fast-check';
import { LoroDoc, LoroText, type LoroTreeNode, type Value } from 'loro-crdt';
import { expect, it } from 'vitest';
import { isId } from '../id.ts';
import type { BlockId } from '../schema/block.ts';
import {
  type Device,
  type DeviceName,
  exchange,
  nextTask,
  runStep,
  step as outlineStep,
  twoDevices,
} from '../testing/outline-script.ts';
import {
  allBlocks,
  plant,
  runSketchStep,
  sketchesOf,
  SHAPE,
  sketchStep,
  textOf,
} from '../testing/sketch-script.ts';
import { outlineNodes } from './outline-nodes.ts';
import { blockIds } from './sketch-nodes.ts';
import { type Block, readSketches, type Sketches } from './sketch.ts';
import { sketchTree } from './trees.ts';

/** Every word of a run is made once, as a letter and a number: `a7`. */
const wordsIn = (blocks: readonly Block[]): string[] =>
  blocks.flatMap((block) => textOf(block).match(/[abo]\d+/g) ?? []);

const STORED = new Set(['id', 'text', 'type', 'checked', 'collapsed', 'gone']);

/** What is wrong with the sketches of a device that knows these blocks. */
function problems({ doc }: Device, sketches: Sketches, known: ReadonlySet<BlockId>): string[] {
  const found: string[] = [];
  const tree = sketchTree(doc);
  const roots = tree.roots();

  // Invariant 1: a section and its node name each other, one to one; and there is one more node.
  const { sections } = outlineNodes(doc);
  if (roots.length !== sections.length + 1) found.push(`${String(roots.length)} nodes at the top`);
  for (const { id, node } of sections) {
    const own = roots.filter(({ data }) => data.get('section') === id);
    if (own.length !== 1 || own[0]?.id !== node.data.get('sketch'))
      found.push(`${id} has no sketch`);
    if (sketches.sections.get(id)?.node !== own[0]?.id) found.push(`${id} is read wrongly`);
  }

  // Invariant 2, and nobody deletes a node.
  const ids = blockIds(doc);
  if (new Set(ids.values()).size !== ids.size) found.push('an ID is there twice');
  const nodes = tree.getNodes({ withDeleted: true }).length;
  if (nodes !== ids.size + roots.length) found.push(`${String(nodes)} nodes, some deleted`);
  for (const [node, id] of ids) {
    const data = tree.getNodeByID(node)?.data;
    if (!isId(id, 'blk') || !known.has(id)) found.push(`${id} is not ours`);
    if (data?.get('id') !== id) found.push(`${id} is not stored`);
    const keys = (data?.keys() ?? []).map(String);
    for (const key of keys) if (!STORED.has(key)) found.push(`${id} holds ${key}`);
  }
  for (const id of known) if (![...ids.values()].includes(id)) found.push(`${id} is lost`);

  for (const block of allBlocks(sketches)) {
    if (block.unreadable.length > 0) found.push(`${block.id} cannot be read`);
    const isGone = tree.getNodeByID(block.node)?.data.get('gone') === true;
    if (isGone && textOf(block) === '' && block.children.length === 0) found.push('a gone block');
  }
  return found;
}

/** Sections with their sketches are moved, deleted and restored meanwhile. */
const step = fc.oneof(
  { weight: 3, arbitrary: sketchStep },
  { weight: 1, arbitrary: outlineStep.filter((step) => 'section' in step) },
);

/** A run takes about 25 ms. */
const TIMEOUT_MS = 5_000 + (fc.readConfigureGlobal().numRuns ?? 100) * 150;

it(
  'M01-01b whatever two devices do to their sketches, undo and exchange, both end alike, and no block and no word is lost that nobody took away',
  { timeout: TIMEOUT_MS },
  async () => {
    const seen = { removed: 0, came: 0, carried: 0 };
    await fc.assert(
      fc.property(
        fc.nat(),
        fc.array(step, { minLength: 1, maxLength: 40, size: 'max' }),
        async (seed, steps) => {
          await nextTask();
          const { a, b } = twoDevices(['one', 'two'], seed);
          const devices = { a, b };
          const first = [...sketchesOf(a).sections.values()][0]?.node;
          if (first === undefined || first === null) throw new Error('a section without a sketch');
          const base = plant(a, first, SHAPE);
          a.reopen();
          b.receive(a);
          const known = { a: new Set(base.map(({ id }) => id)), b: new Set<BlockId>() };
          for (const id of known.a) known.b.add(id);
          const writer = new Map<string, DeviceName>();
          const undone = new Set<DeviceName>();
          const removed = new Set<string>();
          /** On which devices a word went to another block. */
          const carried = new Map<string, Set<DeviceName>>();
          try {
            for (const [index, next] of steps.entries()) {
              if (next.kind === 'sync') {
                for (const name of ['a', 'b'] as const) {
                  if (next.to !== name && next.to !== 'both') continue;
                  const from = name === 'a' ? 'b' : 'a';
                  devices[name].receive(devices[from]);
                  for (const id of known[from]) known[name].add(id);
                  expect(problems(devices[name], sketchesOf(devices[name]), known[name])).toEqual(
                    [],
                  );
                }
                continue;
              }
              const at = devices[next.device];
              if ('times' in next) undone.add(next.device);
              const word = `${next.device}${String(index)}`;
              if ('section' in next) runStep(at, next, word);
              const done = 'section' in next ? {} : runSketchStep(at, next, word);
              if (done.created !== undefined) known[next.device].add(done.created);
              for (const gone of wordsIn(done.removed ?? [])) removed.add(gone);
              for (const word of done.carried ? wordsIn([done.carried]) : []) {
                carried.set(word, (carried.get(word) ?? new Set()).add(next.device));
              }
              const after = sketchesOf(at);
              if (wordsIn(allBlocks(after)).includes(word)) writer.set(word, next.device);
              expect(problems(at, after, known[next.device])).toEqual([]);
            }
            exchange(a, b);
            const end = sketchesOf(a);
            expect(sketchesOf(b)).toEqual(end);
            expect(b.doc.toJSON()).toEqual(a.doc.toJSON());
            expect(problems(a, end, new Set([...known.a, ...known.b]))).toEqual([]);

            // Only who wrote a word can undo it; anybody can take it away who sees it.
            const words = wordsIn(allBlocks(end));
            for (const word of [...base.map((_, index) => `o${String(index)}`), ...writer.keys()]) {
              const by = writer.get(word);
              if (removed.has(word) || (by !== undefined && undone.has(by))) continue;
              const found = words.filter((other) => other === word).length;
              // Two devices that carry the same words to different blocks at the same time leave
              // them in both (data-model.md).
              const areMore = carried.get(word)?.size === 2;
              expect({ word, found }).toEqual({ word, found: areMore ? Math.max(found, 1) : 1 });
            }
            seen.removed += Number(removed.size > 0);
            seen.carried += Number(carried.size > 0);
            seen.came += Number(
              allBlocks(end).some(({ node }) =>
                sketchTree(a.doc).getNodeByID(node)?.data.get('gone'),
              ),
            );
          } finally {
            a.free();
            b.free();
          }
        },
      ),
    );
    // The runs reach what the property is about: also blocks taken away that came to light again.
    expect(Math.min(seen.removed, seen.came, seen.carried)).toBeGreaterThan(0);
  },
);

/** A value that another program could have put into any field. */
const anything = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom<Value>('blk-00000001', 'blk-00000002', 'sec-00000001') },
  { weight: 2, arbitrary: fc.constantFrom<Value>(true, null, '', 7, 'words', { a: [1] }) },
  { weight: 4, arbitrary: fc.constant(undefined) },
);
const FIELDS = ['id', 'text', 'type', 'checked', 'gone', 'section'] as const;

it('M01-01b whatever stands in the tree, every block that says something is read once', async () => {
  await fc.assert(
    fc.property(
      fc.array(
        fc.record({
          parent: fc.nat(),
          fields: fc.tuple(...FIELDS.map(() => anything)),
          words: fc.constantFrom(undefined, '', 'words'),
        }),
        { maxLength: 30, size: 'max' },
      ),
      async (nodes) => {
        await nextTask();
        const doc = new LoroDoc();
        const tree = sketchTree(doc);
        const made: LoroTreeNode[] = [];
        for (const { parent, fields, words } of nodes) {
          // One more than there are, for the top.
          const node = tree.createNode(made[parent % (made.length + 1)]?.id);
          FIELDS.forEach((name, at) => {
            const value = fields[at];
            if (value !== undefined) node.data.set(name, value);
          });
          if (words !== undefined) node.data.setContainer('text', new LoroText()).insert(0, words);
          made.push(node);
        }
        doc.commit();
        const blocks = allBlocks(readSketches(doc));
        const shown = new Map(blocks.map((block) => [block.node, block]));
        expect(shown.size).toBe(blocks.length);
        expect(new Set(blocks.map(({ id }) => id)).size).toBe(blocks.length);
        // Those at the top that say nothing of an ID or a text hold the blocks of a section.
        const isABlock = (node: LoroTreeNode): boolean =>
          node.parent() !== undefined ||
          ['id', 'text'].some((name) => node.data.get(name) !== undefined);
        for (const node of made.filter(isABlock)) {
          const text = node.data.get('text');
          const says = text instanceof LoroText ? text.length > 0 : Boolean(text);
          const isShown = shown.has(node.id);
          if (says || node.data.get('gone') !== true) expect(isShown).toBe(true);
          else if (isShown) expect(shown.get(node.id)?.children).not.toEqual([]);
        }
        doc.free();
      },
    ),
  );
});
