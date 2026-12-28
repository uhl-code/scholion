import * as fc from 'fast-check';
import { expect, it } from 'vitest';

const FAILURE = /seed: (-?\d+), path: "([\d:]+)"/;

/** What a failing property reports; empty when it passes. */
async function failureOf(run: Promise<void>): Promise<string> {
  try {
    await run;
    return '';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

it('M00-13 a failing property prints the seed and path that replay it', async () => {
  // Fails on every run, so that even FC_NUM_RUNS=1 finds a counterexample.
  const property = fc.property(fc.integer({ min: 1000 }), (value) => value < 1000);

  const report = await failureOf(fc.assert(property));
  const [, seed, path] = FAILURE.exec(report) ?? [];
  expect(seed, report).toBeDefined();
  expect(path, report).toBeDefined();

  // Shrinking stays on, so the printed counterexample is the smallest failing value.
  expect(report).toContain('Counterexample: [1000]');

  // The path leads straight to that value: the replay fails on its first run, without shrinking.
  const values: number[] = [];
  const replayed = fc.property(fc.integer({ min: 1000 }), (value) => {
    values.push(value);
    return value < 1000;
  });
  const replay = await failureOf(fc.assert(replayed, { seed: Number(seed), path: path ?? '' }));
  expect(values[0], replay).toBe(1000);
  expect(replay).toContain('Property failed after 1 tests');
  expect(replay).toContain('Counterexample: [1000]');
});

it('M00-13 FC_NUM_RUNS sets how often each property runs', async () => {
  let runs = 0;
  await fc.assert(
    fc.property(fc.nat(), () => {
      runs += 1;
    }),
  );
  // Unset or empty keeps fast-check's default of 100 (scripts/src/vitest/settings.ts).
  const raised = process.env['FC_NUM_RUNS'];
  expect(runs).toBe(raised === undefined || raised === '' ? 100 : Number(raised));
});

it('M00-13 the time limit of a property grows with FC_NUM_RUNS', ({ task }) => {
  const runs = fc.readConfigureGlobal().numRuns ?? 100;
  // Above Vitest's 5 s, which 10,000 runs can exceed (scripts/src/vitest/settings.ts).
  expect(task.timeout).toBe(5_000 + runs * 20);
});
