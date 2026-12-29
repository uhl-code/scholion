import { expect, it } from 'vitest';
// Not inside the test: loading takes longer with everything a package gains, a test has 5 seconds.
import * as entry from './index.ts';

it('M00-03: the entry point loads', () => {
  expect(entry).toBeDefined();
});
