import { expect, it } from 'vitest';
import { APP_NAME } from './index.ts';

it('M00-03: the entry point exports the product name as one trimmed, single-line constant', () => {
  expect(APP_NAME).toMatch(/^\S(?:.*\S)?$/);
});
