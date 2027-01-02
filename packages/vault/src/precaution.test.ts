import { describe, expect, it, vi } from 'vitest';
import type { DataFileName } from './data-file.ts';
import { noteIn, Precaution } from './precaution.ts';
import { paper } from './testing/paper.ts';

const A: DataFileName = 'sync/dev-0000test/1-1.loro';
const B: DataFileName = 'sync/dev-0000test/1-2.loro';

describe('M01-03d a file over which the page ends', () => {
  it('is left out after the third time', () => {
    const note = paper();
    for (let start = 0; start < 3; start++) {
      const precaution = new Precaution(note);
      expect(precaution.isLeftOut(A)).toBe(false);
      precaution.begins(A);
    }
    const fourth = new Precaution(note);
    expect([fourth.isLeftOut(A), fourth.isLeftOut(B)]).toEqual([true, false]);
    fourth.begins(B);
    fourth.isOver();
    // And it stays so, without being touched again.
    expect(new Precaution(note).isLeftOut(A)).toBe(true);
  });

  it('is fine again once the project was opened, and not before', () => {
    const note = paper();
    for (let start = 0; start < 2; start++) new Precaution(note).begins(A);
    const third = new Precaution(note);
    third.begins(A);
    third.begins(B);
    third.rests();
    // It was read, but not taken in: the page can still end over it.
    third.begins(A);
    expect(new Precaution(note).isLeftOut(A)).toBe(true);

    const other = paper();
    for (let start = 0; start < 2; start++) new Precaution(other).begins(A);
    const opened = new Precaution(other);
    opened.begins(A);
    opened.isOver();
    for (let start = 0; start < 2; start++) new Precaution(other).begins(A);
    expect(new Precaution(other).isLeftOut(A)).toBe(false);
  });

  it('is tried again when the author says so', () => {
    const note = paper();
    for (let start = 0; start < 3; start++) new Precaution(note).begins(A);
    const precaution = new Precaution(note);
    precaution.forget();
    expect(precaution.isLeftOut(A)).toBe(false);
    expect(new Precaution(note).isLeftOut(A)).toBe(false);
  });

  it('leaves no note behind if there is nothing to say', () => {
    const note = paper();
    const precaution = new Precaution(note);
    precaution.begins(A);
    expect(note.text).not.toBeNull();
    precaution.rests();
    expect(note.text).toBeNull();
  });

  it('is written down once, however often it begins', () => {
    const note = paper();
    const write = vi.spyOn(note, 'write');
    const precaution = new Precaution(note);
    precaution.rests();
    precaution.begins(A);
    precaution.begins(A);
    expect(write).toHaveBeenCalledTimes(1);
  });
});

it.each([null, '', '{', '[]', '{"current":1,"ends":{}}', '{"current":null,"ends":{"a":-1}}'])(
  'M01-03d a note that nobody understands says nothing (%s)',
  (text) => {
    const note = paper(text);
    for (let start = 0; start < 3; start++) {
      const precaution = new Precaution(note);
      expect(precaution.isLeftOut(A)).toBe(false);
      precaution.begins(A);
    }
    expect(new Precaution(note).isLeftOut(A)).toBe(true);
  },
);

describe('M01-03d a note in the storage of the browser', () => {
  it('is there at the next start, under its own key', () => {
    const entries = new Map<string, string>();
    const storage = {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, text: string) => void entries.set(key, text),
      removeItem: (key: string) => void entries.delete(key),
    } as Storage;
    const note = noteIn(() => storage, 'loading.prj-1');
    note.write('Eins');
    expect([note.read(), noteIn(() => storage, 'loading.prj-2').read()]).toEqual(['Eins', null]);
    note.write(null);
    expect(entries.size).toBe(0);
  });

  it('blames no file that was noted before the storage was full', () => {
    const entries = new Map([['loading', 'Eins']]);
    const storage = {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: () => {
        throw new DOMException('no room', 'QuotaExceededError');
      },
      removeItem: (key: string) => void entries.delete(key),
    } as unknown as Storage;
    const note = noteIn(() => storage, 'loading');
    note.write('Zwei');
    expect(note.read()).toBeNull();
  });

  it('is none where the browser refuses it', () => {
    const note = noteIn(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    }, 'loading');
    note.write('Eins');
    note.write(null);
    expect(note.read()).toBeNull();
  });
});
