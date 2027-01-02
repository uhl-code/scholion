import { type LoroDoc, LoroList, type LoroMap } from 'loro-crdt';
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

/** Switches on the packs the project does not use yet; the caller commits. */
export function addPacks(doc: LoroDoc, ids: readonly string[]): void {
  const map = doc.getMap('meta');
  const known = readPacks(map.get(PACKS)).ids;
  const all = packIds.parse([...new Set([...known, ...ids])]);
  const added = all.slice(known.length);
  if (added.length === 0) return;
  const list = ensurePacks(map);
  const isFull = list.length + added.length > MAX_ENTRIES;
  if (isFull) list.clear();
  for (const id of isFull ? all : added) list.push(id);
}

/** The list, for writing; something else in its place gives way, as in `ensureText`. */
function ensurePacks(map: LoroMap): LoroList {
  const stored = map.get(PACKS);
  if (stored instanceof LoroList) return stored;
  if (stored !== undefined) map.delete(PACKS);
  return map.ensureMergeableList(PACKS);
}
