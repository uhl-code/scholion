// The page reloads itself between generating a project and opening it. This note in the tab's
// session storage tells the reloaded page to go on by itself, and only with the same settings.
const RESUME_KEY = 'scholion-lab:crdt-load:resume';

export type SessionNotes = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Leaves the note just before the page reloads itself. */
export function noteResume(notes: SessionNotes, search: string): void {
  notes.setItem(RESUME_KEY, search);
}

/** Whether this load is the page's own reload with the same settings; the note is used up. */
export function takeResume(notes: SessionNotes, search: string): boolean {
  const resume = notes.getItem(RESUME_KEY) === search;
  notes.removeItem(RESUME_KEY);
  return resume;
}
