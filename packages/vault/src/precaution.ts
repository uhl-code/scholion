// A file can bring the whole page to its end: Loro takes minutes over it, or all the memory there is
// (docs/tech/storage-sync.md#files-over-which-loro-fails). Nobody is left then to say which one it
// was. So it is written down before, and found at the next start.
import { z } from 'zod';
import type { DataFileName } from './data-file.ts';

/** Twice can be chance: the author closed the app, or the system did. */
const MAX_ENDS = 3;

/** A place for a few words that is written at once. */
export interface Note {
  read(): string | null;
  /** Nothing any more: `null`. */
  write(text: string | null): void;
}

const noted = z.strictObject({
  /** The file that was being taken in. */
  current: z.string().nullable(),
  /** How often the page has ended over each since the project was opened the last time. */
  ends: z.record(z.string(), z.int().positive()),
});

/** An entry of `localStorage`, which unlike files is there without waiting. */
export const noteIn = (storage: () => Storage, key: string): Note => ({
  read: () => {
    try {
      return storage().getItem(key);
    } catch {
      return null;
    }
  },
  write(text) {
    try {
      // What was noted before must not stay if there is no room for anything new, or the next start
      // would blame a file that has long been taken in.
      storage().removeItem(key);
      if (text !== null) storage().setItem(key, text);
    } catch {
      // The browser keeps nothing for this page, or not this much. Then nothing is known at the next
      // start, as if there were no note.
    }
  },
});

/** For one start and one project. If the last start ended over a file, that counts from now on. */
export class Precaution {
  readonly #note: Note;
  readonly #ends: Map<string, number>;
  #current: DataFileName | null = null;

  constructor(note: Note) {
    this.#note = note;
    const { current, ends } = readNote(note);
    this.#ends = new Map(Object.entries(ends));
    if (current !== null) this.#ends.set(current, (this.#ends.get(current) ?? 0) + 1);
  }

  /** Whether this file is not touched any more. */
  isLeftOut(name: DataFileName): boolean {
    return this.#isTooMuch(name);
  }

  /** From here on it is this file's fault if the page ends. */
  begins(name: DataFileName): void {
    if (name === this.#current) return;
    this.#current = name;
    this.#write();
  }

  /** From here on it is no file's fault. */
  rests(): void {
    if (this.#current === null) return;
    this.#current = null;
    this.#write();
  }

  /** The project is open: all of them were touched that it needs, and the page is still there. */
  isOver(): void {
    for (const name of this.#ends.keys()) {
      if (!this.#isTooMuch(name)) this.#ends.delete(name);
    }
    this.#current = null;
    this.#write();
  }

  /** The author wants all of them tried again. */
  forget(): void {
    this.#ends.clear();
    this.#write();
  }

  #isTooMuch(name: string): boolean {
    return (this.#ends.get(name) ?? 0) >= MAX_ENDS;
  }

  #write(): void {
    const isEmpty = this.#current === null && this.#ends.size === 0;
    const ends = Object.fromEntries(this.#ends);
    this.#note.write(isEmpty ? null : JSON.stringify({ current: this.#current, ends }));
  }
}

/** Another version of the app may have written something else there: then nothing is known. */
function readNote(note: Note): z.infer<typeof noted> {
  try {
    return noted.parse(JSON.parse(note.read() ?? ''));
  } catch {
    return { current: null, ends: {} };
  }
}
