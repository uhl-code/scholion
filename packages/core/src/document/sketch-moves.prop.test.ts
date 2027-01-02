// Any selection in any sketch, indented, taken out or moved.
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { indentBlocks, moveBlocks, outdentBlocks, removeBlocks } from '../commands/sketch.ts';
import { must, nextTask, twoDevices } from '../testing/outline-script.ts';
import { allBlocks, createBlock, sketchesOf, textOf } from '../testing/sketch-script.ts';
import type { SectionId } from '../schema/section.ts';
import type { Block, BlockRef } from './sketch.ts';

interface Line {
  readonly name: string;
  readonly level: number;
  readonly above: string | undefined;
}

/** What is shown, from top to bottom. */
const linesOf = (blocks: readonly Block[], level = 1, above?: string): readonly Line[] =>
  blocks.flatMap((block) => {
    const name = textOf(block);
    return [{ name, level, above }, ...linesOf(block.children, level + 1, name)];
  });

/** A run takes about 20 ms. */
const TIMEOUT_MS = 5_000 + (fc.readConfigureGlobal().numRuns ?? 100) * 200;

it(
  'SKZ-01 M01-02a blocks that are indented or taken out keep every line in its place on the page',
  { timeout: TIMEOUT_MS },
  async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.nat(), { minLength: 1, maxLength: 12, size: 'max' }),
        fc.array(fc.nat(), { minLength: 1, maxLength: 5, size: 'max' }),
        fc.array(fc.nat(), { maxLength: 2 }),
        fc.constantFrom('indent', 'outdent', 'move'),
        fc.nat({ max: 5 }),
        async (parents, picked, hidden, kind, index) => {
          await nextTask();
          const { a, b } = twoDevices(['one', 'two']);
          try {
            const [one, two] = [...sketchesOf(a).sections.keys()];
            if (one === undefined || two === undefined) throw new Error('two sections');
            const inOne = sketchesOf(a).sections.get(one)?.node ?? '0@0';
            const linesIn = (section: SectionId): readonly Line[] =>
              linesOf(sketchesOf(a).sections.get(section)?.blocks ?? []);
            const made: BlockRef[] = [];
            for (const [at, parent] of parents.entries()) {
              const into = made[parent % (made.length + 1)]?.node ?? inOne;
              made.push(createBlock(a, { parent: into, index: parent % 3 }, `t${String(at)}`));
            }
            const choose = (from: readonly BlockRef[], all: readonly number[]) =>
              all.flatMap((at) => from[at % from.length] ?? []);
            // Blocks nobody sees any more stand between the others.
            for (const block of choose(made, hidden))
              must(a.run(removeBlocks, { blocks: [block] }));
            const blocks = choose(made, picked);
            const before = linesIn(one);
            const isPicked = (line: Line): boolean =>
              allBlocks(sketchesOf(a)).some(
                (block) => textOf(block) === line.name && blocks.some(({ id }) => id === block.id),
              );
            const goes = new Set<string>();
            for (const line of before) if (isPicked(line)) goes.add(line.name);
            const around = new Map(before.map(({ name, above }) => [name, above]));
            const isIn = (name: string | undefined, all: ReadonlySet<string>): boolean => {
              for (let at = name; at !== undefined; at = around.get(at))
                if (all.has(at)) return true;
              return false;
            };
            const outermost = before.filter(
              ({ name, above }) => goes.has(name) && !isIn(above, goes),
            );

            if (kind === 'move') {
              const place = { parent: { section: two }, index };
              must(a.run(moveBlocks, { blocks, place }));
              const names = (lines: readonly Line[]) => lines.map(({ name }) => name);
              const [stayed, went] = [one, two].map(linesIn);
              expect(names(went ?? [])).toEqual(names(before).filter((name) => isIn(name, goes)));
              expect(names(stayed ?? [])).toEqual(
                names(before).filter((name) => !isIn(name, goes)),
              );
              return;
            }
            must(a.run(kind === 'indent' ? indentBlocks : outdentBlocks, { blocks }));
            const after = linesIn(one);
            expect(after.map(({ name }) => name)).toEqual(before.map(({ name }) => name));
            const levelAfter = new Map(after.map(({ name, level }) => [name, level]));
            for (const { name, level } of before) {
              const now = levelAfter.get(name) ?? NaN;
              const isOutermost = outermost.some((line) => line.name === name);
              if (kind === 'outdent') {
                if (isOutermost) expect(now).toBe(Math.max(level - 1, 1));
                // What followed one of them went into it.
                else if (!isIn(name, goes)) expect(now).toBe(level);
              } else if (!isIn(name, goes)) {
                expect(now).toBe(level);
              } else {
                // The first ones in a place have no other above them, and stay.
                expect([level, level + 1]).toContain(now);
              }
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
