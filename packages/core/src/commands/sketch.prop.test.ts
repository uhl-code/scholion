// Commands on sketches into which other programs have written whatever they liked.
import * as fc from 'fast-check';
import { LoroText, type Value } from 'loro-crdt';
import { expect, it } from 'vitest';
import type { Block } from '../document/sketch.ts';
import { sketchTree } from '../document/trees.ts';
import { MAX_DEPTH } from '../schema/block.ts';
import { type Device, nextTask, Refused, twoDevices } from '../testing/outline-script.ts';
import { runSketchStep, sketchAct, sketchesOf, textOf } from '../testing/sketch-script.ts';

const anything = fc.oneof(
  { weight: 1, arbitrary: fc.constantFrom<Value>('blk-00000001', 'sec-00000001', true, null, 7) },
  { weight: 3, arbitrary: fc.constant(undefined) },
);
const FIELDS = ['id', 'type', 'checked', 'gone', 'collapsed', 'section'] as const;
const foreignNode = fc.record({
  parent: fc.nat(),
  /** One under the other. */
  count: fc.oneof(
    { weight: 30, arbitrary: fc.constant(1) },
    { weight: 1, arbitrary: fc.constant(MAX_DEPTH - 1) },
  ),
  fields: fc.tuple(...FIELDS.map(() => anything)),
  text: fc.oneof(
    { weight: 6, arbitrary: fc.constantFrom('some words', 'plain words', '') },
    { weight: 1, arbitrary: fc.constantFrom(undefined, 7) },
  ),
});

/** What the author sees, in lines: how deep each is, what it says and of which kind it is. */
function linesOf(at: Device): readonly string[] {
  const lines = (blocks: readonly Block[], place: string, level = 1): readonly string[] =>
    blocks.flatMap((block) => {
      const { type, checked, collapsed, children } = block;
      const line = [place, level, textOf(block), type, checked, collapsed].join(' ');
      return [line, ...lines(children, place, level + 1)];
    });
  const { sections, unsorted } = sketchesOf(at);
  return [...sections, ['', unsorted] as const].flatMap(([id, { blocks }]) => lines(blocks, id));
}

/** Does it, or says that it was refused for what other programs have written. */
function isDone(
  at: Device,
  ...[act, word]: [Parameters<typeof runSketchStep>[1], string]
): boolean {
  try {
    runSketchStep(at, act, word);
    return true;
  } catch (error) {
    if (error instanceof Refused && ['locked', 'too-deep'].includes(String(error.code)))
      return false;
    throw error;
  }
}

/** A run takes about 30 ms. */
const TIMEOUT_MS = 5_000 + (fc.readConfigureGlobal().numRuns ?? 100) * 200;

it(
  'M01-02a whatever other programs have left, a change is done and can be undone, or refused with nothing written',
  { timeout: TIMEOUT_MS },
  async () => {
    await fc.assert(
      fc.property(
        fc.array(foreignNode, { minLength: 1, maxLength: 12, size: 'max' }),
        fc.array(sketchAct, { minLength: 1, maxLength: 12, size: 'max' }),
        async (nodes, acts) => {
          await nextTask();
          const { a, b } = twoDevices(['one', 'two']);
          try {
            const tree = sketchTree(a.doc);
            const made = tree.roots();
            for (const { parent, count, fields, text } of nodes) {
              // One more than there are, for the top.
              const above = made[parent % (made.length + 1)];
              let node = tree.createNode(above?.id);
              for (let level = 1; level < count; level++) node = tree.createNode(node.id);
              for (const [at, name] of FIELDS.entries()) {
                const value = fields[at];
                if (value !== undefined) node.data.set(name, value);
              }
              if (text === 'some words')
                node.data.setContainer('text', new LoroText()).insert(0, text);
              else if (text !== undefined) node.data.set('text', text);
              made.push(node);
            }
            a.commit('sys:foreign');
            a.forget();
            for (const [index, act] of acts.entries()) {
              const before = linesOf(a);
              const count = a.doc.opCount();
              if (!isDone(a, act, `w${String(index)}`)) expect(a.doc.opCount()).toBe(count);
              const after = linesOf(a);
              if (JSON.stringify(after) === JSON.stringify(before)) continue;
              a.undo();
              expect(linesOf(a)).toEqual(before);
              a.redo();
              expect(linesOf(a)).toEqual(after);
            }
          } finally {
            a.free();
            b.free();
          }
        },
      ),
    );
  },
);
