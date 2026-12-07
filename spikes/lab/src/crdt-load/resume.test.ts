import { describe, expect, it } from 'vitest';
import { noteResume, type SessionNotes, takeResume } from './resume.ts';

describe('going on after the page reloads itself', () => {
  function notes(): SessionNotes & { readonly size: () => number } {
    const stored = new Map<string, string>();
    return {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => {
        stored.set(key, value);
      },
      removeItem: (key) => {
        stored.delete(key);
      },
      size: () => stored.size,
    };
  }

  it('M00-10 the reloaded page goes on by itself, once, and only with the same settings', () => {
    const session = notes();
    expect(takeResume(session, '?pages=100')).toBe(false);
    noteResume(session, '?pages=100');
    expect(takeResume(session, '?pages=100')).toBe(true);
    expect(session.size()).toBe(0);
    expect(takeResume(session, '?pages=100')).toBe(false);

    noteResume(session, '');
    expect(takeResume(session, '?pages=100')).toBe(false);
    expect(session.size()).toBe(0);
    noteResume(session, '');
    expect(takeResume(session, '')).toBe(true);
  });
});
