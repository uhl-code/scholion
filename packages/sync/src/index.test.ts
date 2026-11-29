import { expect, it } from 'vitest';

it('M00-03: the entry point loads', async () => {
  await expect(import('./index.ts')).resolves.toBeDefined();
});
