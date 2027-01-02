// What stays of a page when it has ended, for tests.
import type { Note } from '../precaution.ts';

export const paper = (text: string | null = null): Note & { text: string | null } => ({
  text,
  read() {
    return this.text;
  },
  write(words) {
    this.text = words;
  },
});
