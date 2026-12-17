// The order in which the Yjs loader applies update files (M00-10f): Yjs re-tries every update
// that came before the changes it builds on, so the loader restores the order the devices wrote.
import { describe, expect, it } from 'vitest';
import { byCounter } from './load.ts';

const files = (...paths: string[]): { path: string }[] => paths.map((path) => ({ path }));

describe('the order of the Yjs update files', () => {
  it('M00-10f follows the counters in the file names, not the names as text', () => {
    const sorted = files(
      '.scholion/sync/dev-b/7-10.yjs',
      '.scholion/sync/dev-a/5-2.yjs',
      '.scholion/sync/dev-a/5-10.yjs',
      '.scholion/sync/dev-b/7-2.yjs',
      '.scholion/sync/dev-a/5-0.yjs',
    ).sort(byCounter);
    expect(sorted.map(({ path }) => path)).toEqual([
      '.scholion/sync/dev-a/5-0.yjs',
      '.scholion/sync/dev-a/5-2.yjs',
      '.scholion/sync/dev-b/7-2.yjs',
      '.scholion/sync/dev-a/5-10.yjs',
      '.scholion/sync/dev-b/7-10.yjs',
    ]);
  });

  it('M00-10f puts a file without a counter last, ordered by its name', () => {
    const sorted = files('b.yjs', '.scholion/sync/dev-a/5-3.yjs', 'a.yjs').sort(byCounter);
    expect(sorted.map(({ path }) => path)).toEqual([
      '.scholion/sync/dev-a/5-3.yjs',
      'a.yjs',
      'b.yjs',
    ]);
  });
});
