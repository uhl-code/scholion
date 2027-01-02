import { type LoroDoc, LoroList } from 'loro-crdt';
import { MAX_PACKS, META_DEFAULTS, metaFields, packIds, type ProjectMeta } from '../schema/meta.ts';
import { catalogId } from '../schema/values.ts';
import { type Reading, readFields, writeFields } from './fields.ts';

const PACKS = 'packIds';
/** Whoever reads looks at no more entries; the same pack can be there several times. */
const MAX_ENTRIES = 1_000;
type MetaValues = Omit<ProjectMeta, typeof PACKS>;

/** What the project says about itself, whatever is written there. */
export function readMeta(doc: LoroDoc): Reading<ProjectMeta> {
  const map = doc.getMap('meta');
  const { value, unreadable } = readFields<MetaValues>(map, metaFields, META_DEFAULTS);
  const packs = readPacks(map.get(PACKS));
  return {
    value: { ...value, packIds: packs.ids },
    unreadable: packs.isComplete ? unreadable : [...unreadable, PACKS],
  };
}

/** Two devices that switch on the same pack at the same time leave it in the list twice. */
function readPacks(stored: unknown): { ids: readonly string[]; isComplete: boolean } {
  if (stored === undefined || stored === null) return { ids: [], isComplete: true };
  if (!(stored instanceof LoroList)) return { ids: [], isComplete: false };
  const ids = new Set<string>();
  let isComplete = stored.length <= MAX_ENTRIES;
  for (let index = 0; index < Math.min(stored.length, MAX_ENTRIES); index++) {
    const { success, data } = catalogId.safeParse(stored.get(index));
    if (success && (ids.has(data) || ids.size < MAX_PACKS)) ids.add(data);
    else isComplete = false;
  }
  return { ids: [...ids], isComplete };
}

/** Writes what has changed; the caller commits. */
export function writeMeta(doc: LoroDoc, changes: Partial<MetaValues>): void {
  writeFields<MetaValues>(doc.getMap('meta'), metaFields, META_DEFAULTS, changes);
}

/** Which project this is, and in which format it is written. */
export type Identity = Pick<ProjectMeta, 'projectId' | 'formatVersion'>;

export function identityOf(doc: LoroDoc): Identity {
  const { projectId, formatVersion } = readMeta(doc).value;
  return { projectId, formatVersion };
}

/**
 * Puts back what another device must not have changed: nobody could open the project again without
 * its format version. A higher version stays, because a later version of the app writes one.
 */
export function keepIdentity(doc: LoroDoc, { projectId, formatVersion }: Identity): void {
  const now = identityOf(doc);
  const isLower = (now.formatVersion ?? 0) < (formatVersion ?? 0);
  writeMeta(doc, {
    ...(projectId === null ? {} : { projectId }),
    ...(isLower ? { formatVersion } : {}),
  });
}

/** Switches on the packs the project does not use yet; the caller commits. */
export function addPacks(doc: LoroDoc, ids: readonly string[]): void {
  const map = doc.getMap('meta');
  const known = readPacks(map.get(PACKS)).ids;
  const all = packIds.parse([...new Set([...known, ...ids])]);
  const added = all.slice(known.length);
  if (added.length === 0) return;
  const list = ensurePacks(doc);
  const isFull = list.length + added.length > MAX_ENTRIES;
  if (isFull) list.clear();
  for (const id of isFull ? all : added) list.push(id);
}

/**
 * The list, for writing. It is made with the project, or where it is missing, in a commit that undo
 * leaves out, for the same reason as a text (`ensureText`); something else in its place gives way.
 */
export function ensurePacks(doc: LoroDoc): LoroList {
  const map = doc.getMap('meta');
  const stored = map.get(PACKS);
  if (stored instanceof LoroList) return stored;
  if (stored !== undefined) map.delete(PACKS);
  return map.ensureMergeableList(PACKS);
}
