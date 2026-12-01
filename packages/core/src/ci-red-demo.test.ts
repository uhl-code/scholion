import { expect, it } from 'vitest';

// Deliberately failing (M00-14): proves that a failing test turns a pull request red. Never merged.
it('M00-14 a deliberately failing test turns the pull request red', () => {
  expect(1 + 1).toBe(3);
});
