import { describe, expect, it } from 'vitest';
import { listedIn, withList } from './service-worker.ts';

const HASH = `sha256-${'a+/9'.repeat(10)}abc=`;
const FIRST = { id: '0123456789abcdef', files: { '/': HASH, '/assets/a-1.js': HASH } };
const code = (version: unknown): string =>
  `const __VERSION__ = ${JSON.stringify(version)};\n(function(){keep(__VERSION__)})();`;

describe('the list in /sw.js', () => {
  it('PLT-01 it is read from its line, and another one put in its place', () => {
    expect(listedIn(code(FIRST))).toEqual(FIRST);
    const second = { id: 'fedcba9876543210', files: { '/': HASH } };
    expect(withList(code(FIRST), second)).toBe(code(second));
  });

  it.each([
    ['no such line', '(function(){})();'],
    ['another id', code({ ...FIRST, id: 'one' })],
    ['a file without a hash', code({ ...FIRST, files: { '/': 'none' } })],
  ])('PLT-01 it refuses %s', (_case, text) => {
    expect(() => listedIn(text)).toThrow();
  });
});
