// Snapshots of what a user can see of one device's outline, for the two-device property of M00-10e:
// taken before and after a step, they show what the step changed.
import type { Outline, SectionId, SectionStatus, SectionView } from '../outline.ts';

/** Where a section is: under a section, at the top level (null), or under a hidden node. */
export type Parent = SectionId | null | 'trash' | 'nursery';

/** What a user can see of one device's outline, keyed by section. */
export interface Snapshot {
  readonly parent: ReadonlyMap<SectionId, Parent>;
  readonly children: ReadonlyMap<Parent, readonly SectionId[]>;
  readonly title: ReadonlyMap<SectionId, string>;
  /** The words of each title, sorted: a multiset. */
  readonly words: ReadonlyMap<SectionId, string>;
  readonly status: ReadonlyMap<SectionId, SectionStatus>;
  readonly deletedAt: ReadonlyMap<SectionId, string | null>;
}

// Every word of a run is a device's letter and a number, so words that undo restores twice without
// the space between them (`o2o2`, ADR-0003) still count as two.
export const tokens = (title: string): string[] => title.match(/[oab]\d+/g) ?? [];

export function snapshot(outline: Outline): Snapshot {
  const parent = new Map<SectionId, Parent>();
  const children = new Map<Parent, SectionId[]>();
  const title = new Map<SectionId, string>();
  const words = new Map<SectionId, string>();
  const status = new Map<SectionId, SectionStatus>();
  const deletedAt = new Map<SectionId, string | null>();
  const visit = (sections: readonly SectionView[], at: Parent): void => {
    children.set(
      at,
      sections.map(({ id }) => id),
    );
    for (const section of sections) {
      parent.set(section.id, at);
      title.set(section.id, section.title);
      words.set(section.id, tokens(section.title).sort().join(' '));
      status.set(section.id, section.status);
      deletedAt.set(section.id, section.deletedAt);
      visit(section.children, section.id);
    }
  };
  const view = outline.view();
  visit(view.sections, null);
  visit(view.trash, 'trash');
  visit(view.withdrawn, 'nursery');
  return { parent, children, title, words, status, deletedAt };
}

/**
 * Where every section is, leaving out the place of `left` (not the places of its children): each
 * place with the sections in it, in order, sorted by place so that two can be compared as text.
 */
export function structure(snap: Snapshot, ...left: SectionId[]): string {
  const places = [...snap.children].map(
    ([at, ids]) => [String(at), ids.filter((id) => !left.includes(id))] as const,
  );
  return JSON.stringify(places.sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * The sections among `candidates` whose move alone explains how the places changed between two
 * snapshots: leaving one out makes the two the same. None when more than one section moved; two
 * when two neighbours swapped, as either can have moved past the other.
 */
export function relocated(
  before: Snapshot,
  after: Snapshot,
  candidates: readonly SectionId[],
): SectionId[] {
  return candidates.filter((id) => structure(after, id) === structure(before, id));
}

/** The sections whose value differs between two snapshots. */
export function changed<T>(
  before: ReadonlyMap<SectionId, T>,
  after: ReadonlyMap<SectionId, T>,
): SectionId[] {
  return [...after].filter(([id, value]) => before.get(id) !== value).map(([id]) => id);
}

export const isWithdrawn = (snap: Snapshot, id: SectionId): boolean =>
  snap.parent.get(id) === 'nursery';

/** Whether a section is outside the outline: deleted, withdrawn, or inside such a section. */
export function isHidden(snap: Snapshot, id: SectionId): boolean {
  let at = snap.parent.get(id);
  while (at !== undefined && at !== null && at !== 'trash' && at !== 'nursery') {
    at = snap.parent.get(at);
  }
  return at === 'trash' || at === 'nursery';
}

/** The words in one multiset and not the other, both ways. */
export function wordChanges(before: string, after: string): string[] {
  const rest = after.split(' ').filter(Boolean);
  const gone: string[] = [];
  for (const word of before.split(' ').filter(Boolean)) {
    const at = rest.indexOf(word);
    if (at === -1) gone.push(word);
    else rest.splice(at, 1);
  }
  return [...gone, ...rest];
}
