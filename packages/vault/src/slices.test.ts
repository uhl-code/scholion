import { expect, it, vi } from 'vitest';
import { inSlices } from './slices.ts';

it('M01-03 long work gives way to the browser after six milliseconds', async () => {
  let time = 100;
  const giveWay = vi.fn(() => {
    time += 50;
    return Promise.resolve();
  });
  const breathe = inSlices(() => time, giveWay);
  time += 5;
  expect(breathe()).toBeUndefined();
  time += 1;
  await breathe();
  expect(giveWay).toHaveBeenCalledTimes(1);
  // The time of the others does not count: a new slice begins behind it.
  time += 5;
  expect(breathe()).toBeUndefined();
  time += 1;
  await breathe();
  expect(giveWay).toHaveBeenCalledTimes(2);
});
