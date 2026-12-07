import { describe, expect, it } from 'vitest';
import { CRDT_LOAD_DEFAULTS, settingsFrom } from './benchmark.ts';

describe('the settings of the page', () => {
  it('M00-10 measure 300 pages and 500 update files, five times, unless ?pages says otherwise', () => {
    expect(settingsFrom('')).toEqual({ pages: 300, updateFiles: 500, seed: 20261207, runs: 5 });
    expect(settingsFrom('?pages=100')).toEqual({ ...CRDT_LOAD_DEFAULTS, pages: 100 });
    expect(settingsFrom('?pages=10')).toEqual({ ...CRDT_LOAD_DEFAULTS, pages: 10 });
  });

  it('M00-10 take only the sizes the page offers', () => {
    for (const search of ['?pages=5000', '?pages=-1', '?pages=abc', '?pages=', '?other=100']) {
      expect(settingsFrom(search), search).toEqual(CRDT_LOAD_DEFAULTS);
    }
  });
});
