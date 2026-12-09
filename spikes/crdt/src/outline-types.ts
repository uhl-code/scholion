// The outline's types and small helpers (outline.ts), apart so that the class stays readable.

export type SectionId = `sec-${string}`;

/** Origins with this prefix are left out of the undo stack (history.ts). */
export const SYSTEM_ORIGIN = 'sys:';

export type SectionStatus = 'idea' | 'sketched' | 'drafted' | 'revised' | 'final';

/** Where a section goes: under `parent` (null: top level), as its `index`-th child. */
export interface Place {
  readonly parent: SectionId | null;
  readonly index: number;
}

/** A section without Loro's identities and sort keys, so that two documents can be compared. */
export interface SectionView {
  readonly id: SectionId;
  readonly title: string;
  readonly status: SectionStatus;
  readonly deletedAt: string | null;
  readonly children: readonly SectionView[];
}

export interface OutlineView {
  readonly sections: readonly SectionView[];
  /** Deleted sections: under the trash node. */
  readonly trash: readonly SectionView[];
  /** Sections whose creation was undone: under the nursery node. */
  readonly withdrawn: readonly SectionView[];
}

/** Where a section was born and with which title, written once in the commit of its birth. */
export interface Birth {
  readonly parent: SectionId | null;
  readonly title: string;
}

/** A birth record as the document holds it, checked: it arrives with imports like any data. */
export function parseBirth(value: unknown): Birth | null {
  if (typeof value !== 'object' || value === null || !('parent' in value && 'title' in value)) {
    return null;
  }
  const { parent, title } = value;
  if (!(parent === null || isSectionId(parent)) || typeof title !== 'string') return null;
  return { parent, title };
}

/** A section that rescueStranded() moved out of a withdrawn one. */
export interface Rescue {
  readonly section: SectionId;
  readonly from: SectionId;
  readonly to: SectionId | null;
}

const SECTION_ID = /^sec-[0-9a-hjkmnp-tv-z]{8}$/;

export function isSectionId(value: unknown): value is SectionId {
  return typeof value === 'string' && SECTION_ID.test(value);
}

/** Words of a title: the runs between white space, with where each starts and ends. */
export function titleWords(title: string): { word: string; start: number; end: number }[] {
  return Array.from(title.matchAll(/\S+/g), (match) => ({
    word: match[0],
    start: match.index,
    end: match.index + match[0].length,
  }));
}
