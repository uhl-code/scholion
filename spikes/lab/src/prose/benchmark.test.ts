import { describe, expect, it } from 'vitest';
import pageHtml from '../../prose/index.html?raw';
import labIndexHtml from '../../index.html?raw';
import { PROSE_DEFAULTS, settingsFrom } from './benchmark.ts';

describe('the typing page', () => {
  it('M00-11a, M00-11k measures 80 characters at each place in 20,000 words, unless the address asks for less', () => {
    const defaults = { words: 20_000, characters: 80, layout: 'visible', binding: 'tree' };
    expect(settingsFrom('')).toEqual(defaults);
    expect(settingsFrom('?characters=20')).toEqual({ ...defaults, characters: 20 });
    expect(settingsFrom('?words=2000')).toEqual({ ...defaults, words: 2000 });
    expect(settingsFrom('?layout=all')).toEqual({ ...defaults, layout: 'all' });
    expect(settingsFrom('?binding=text')).toEqual({ ...defaults, binding: 'text' });
    for (const search of [
      '?characters=5000',
      '?characters=',
      '?words=1',
      '?layout=none',
      '?binding=none',
    ]) {
      expect(settingsFrom(search), search).toEqual(PROSE_DEFAULTS);
    }
  });

  it('M00-11a the lab links to it, and it loads its own entry and links back', () => {
    expect(labIndexHtml).toContain('<a href="/prose/">');
    expect(pageHtml).toContain('src="/src/prose/main.ts"');
    expect(pageHtml).toContain('<a href="/">Spike lab</a>');
  });
});
