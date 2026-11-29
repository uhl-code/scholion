import fc from 'fast-check';
import { expect, it } from 'vitest';

const FAILURE = /seed: (-?\d+), path: "([\d:]+)"/;

it('M00-13 a failing property prints the seed and path that replay it', () => {
  // Fails on every run, so that even FC_NUM_RUNS=1 finds a counterexample.
  const property = fc.property(fc.integer({ min: 1000 }), (value) => value < 1000);

  let report = '';
  try {
    fc.assert(property);
  } catch (error) {
    report = error instanceof Error ? error.message : String(error);
  }
  const [, seed, path] = FAILURE.exec(report) ?? [];
  expect(seed, report).toBeDefined();
  expect(path, report).toBeDefined();

  const replay = fc.check(property, { seed: Number(seed), path: path ?? '' });
  expect(replay.failed).toBe(true);
  // Shrinking stays on, so the printed counterexample is the smallest failing value.
  expect(replay.counterexample).toEqual([1000]);
  expect(report).toContain('Counterexample: [1000]');
});

it('M00-13 FC_NUM_RUNS sets how often each property runs', () => {
  let runs = 0;
  fc.assert(
    fc.property(fc.nat(), () => {
      runs += 1;
    }),
  );
  // Unset or empty keeps fast-check's default of 100 (scripts/src/vitest/settings.ts).
  const raised = process.env['FC_NUM_RUNS'];
  expect(runs).toBe(raised === undefined || raised === '' ? 100 : Number(raised));
});
