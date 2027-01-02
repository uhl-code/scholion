// What the trash shows, and how things leave it. Nothing in the document is ever deleted for that:
// another device may be writing into it or bringing it back at this very moment, and neither would
// survive. What leaves the trash is marked and no longer shown, until somebody has written into it
// after all (docs/tech/data-model.md#what-is-deleted).
import type { LoroDoc, LoroMap, LoroTreeNode } from 'loro-crdt';
import type { Environment } from '../environment.ts';
import { fingerprint } from '../fingerprint.ts';
import { failure, success } from '../result.ts';
import { BLOCK_DEFAULTS, blockFields, type BlockValues } from '../schema/block.ts';
import { SECTION_DEFAULTS, type SectionId, type SectionValues } from '../schema/section.ts';
import { readFields, readTexts } from './fields.ts';
import { readMeta } from './meta.ts';
import { type Changed, readRecords, theHidden, writeRecords } from './outline-changes.ts';
import { outlineNodes, type SectionNode } from './outline-nodes.ts';
import { type Outline, readOutline, type Section } from './outline.ts';
import { saysAnything } from './sketch.ts';
import { sketchRoots } from './sketch-nodes.ts';
import { outlineTree } from './trees.ts';

/** How long something stays in the trash. */
export const TRASH_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1_000;

/** A section directly in the trash, with everything in it. */
export interface TrashedSection extends Section {
  /** What it says, as a fingerprint: whoever empties the trash hands it back. */
  readonly words: string;
}

/** What `outline.emptyTrash` takes of a section: which one, and what it said when it was shown. */
export type Shown = Pick<TrashedSection, 'id' | 'words'>;

/**
 * What the trash shows: deleted sections, and those whose creation was undone although another
 * device had written into them, or did so afterwards (M00-10e).
 */
export function shownInTrash(
  doc: LoroDoc,
  outline: Outline = readOutline(doc),
): readonly TrashedSection[] {
  return trashedIn(doc, outline).filter((section) => !isPurged(section));
}

/**
 * Deletes a section: moves it into the trash, where its 30 days begin. Nothing that undo takes back
 * may make the trash node or put it back to the top, so the caller runs `ensureHiddenNodes` first,
 * in a commit that undo leaves out: a change from elsewhere can have damaged the outline at any time.
 */
export function trashSection(
  doc: LoroDoc,
  id: SectionId,
  { now }: Pick<Environment, 'now'>,
): Changed {
  const nodes = outlineNodes(doc);
  const section = nodes.byId.get(id);
  if (section === undefined) return failure({ code: 'no-such-section', id });
  if (section.area !== 'outline') return failure({ code: 'not-in-outline', id });
  const trash = theHidden(doc, 'trash', nodes);
  outlineTree(doc).move(section.node.id, trash.id, trash.children()?.length ?? 0);
  const words = trashedIn(doc, readOutline(doc)).find((trashed) => trashed.id === id)?.words ?? '';
  writeRecords(section.node, { deleted: { at: toDate(now()), words } });
  return success(true);
}

/**
 * Takes sections out of the trash for good, as they were shown: not one into which another device
 * has written since, or which it has brought back. Says which ones.
 */
export function purgeSections(
  doc: LoroDoc,
  shown: readonly Shown[],
  now: number,
): readonly SectionId[] {
  const words = new Map(shown.map((section) => [section.id, section.words]));
  const all = shownInTrash(doc).filter((section) => words.get(section.id) === section.words);
  mark(doc, all, now);
  return all.map(({ id }) => id);
}

/**
 * Takes out what has been in the trash for 30 days as it is. Where that cannot be known, because the
 * date is missing or cannot be right, or where it says something else than when they began, the 30
 * days begin now. The caller commits with an origin that undo leaves out.
 */
export function tidyTrash(doc: LoroDoc, now: number): void {
  const created = timeOf(readMeta(doc).value.createdAt) ?? -Infinity;
  const due: TrashedSection[] = [];
  const { byId } = outlineNodes(doc);
  for (const section of shownInTrash(doc)) {
    const { deleted, words } = section;
    const since = timeOf(deleted?.at);
    const isKnown = since !== null && (since >= created || created > now);
    // The clock was ahead then, or is behind now. A device whose clock is right will see to it.
    if (isKnown && since > now) continue;
    if (!isKnown || deleted?.words !== words) {
      const node = byId.get(section.id)?.node;
      if (node !== undefined) writeRecords(node, { deleted: { at: toDate(now), words } });
    } else if (now - since >= TRASH_DAYS * DAY_MS) due.push(section);
  }
  mark(doc, due, now);
}

/**
 * Takes away the marks that do not count at this moment, because the section has been brought back
 * or says something else. An undo or redo could otherwise make one count again, and a section would
 * vanish that the author has just deleted (found in the review of M01-01c). A mark with a date that
 * is still to come was set by a clock that is ahead, long before the 30 days were over.
 *
 * Reading what the sections say takes 10 µs for each of their blocks, so that is for when sections
 * or blocks have moved, and may have left one or come into it.
 */
export function dropMarks(doc: LoroDoc, now: number, haveMoved: boolean): void {
  const marked = outlineNodes(doc).sections.filter(
    ({ node }) => node.data.get('purged') !== undefined && readRecords(node).purged !== null,
  );
  const isAway = ({ area }: SectionNode): boolean => area !== 'outline';
  for (const section of marked) if (!isAway(section)) writeRecords(section.node, { purged: null });
  if (!haveMoved || !marked.some(isAway)) return;
  const counting = new Set<SectionId>();
  for (const section of trashedIn(doc, readOutline(doc))) {
    const [since, at] = [timeOf(section.deleted?.at) ?? 0, timeOf(section.purged?.at) ?? 0];
    if (isPurged(section) && (at <= now + DAY_MS || since > now)) counting.add(section.id);
  }
  for (const section of marked.filter(isAway)) {
    if (!counting.has(section.id)) writeRecords(section.node, { purged: null });
  }
}

function mark(doc: LoroDoc, all: readonly TrashedSection[], now: number): void {
  if (all.length === 0) return;
  const { byId } = outlineNodes(doc);
  for (const { id, deleted, words } of all) {
    const node = byId.get(id)?.node;
    if (node === undefined) continue;
    const at = toDate(now);
    if (deleted === null) writeRecords(node, { deleted: { at, words } });
    writeRecords(node, { purged: { at, of: deleted?.at ?? at, words } });
  }
}

/** Whether it has left the trash, and nobody has deleted it anew or written into it since. */
const isPurged = ({ deleted, purged, words }: TrashedSection): boolean =>
  deleted !== null && purged?.of === deleted.at && purged.words === words;

/** All that the trash could show, whether or not it has left it. */
function trashedIn(doc: LoroDoc, { trash, withdrawn }: Outline): readonly TrashedSection[] {
  if (trash.length + withdrawn.length === 0) return [];
  const { sections: sketches } = sketchRoots(doc);
  const areDeleted = new Set(trash);
  const found: { section: Section; says: object[]; isMissed: boolean }[] = [];
  for (const section of [...trash, ...withdrawn]) {
    if (section.level === 0) {
      found.push({ section, says: [], isMissed: areDeleted.has(section) || !isAsBorn(section) });
    }
    // Each section comes before those in it.
    const trashed = found.at(-1);
    if (trashed === undefined) continue;
    trashed.says.push(said(SECTION_SAYS, section));
    for (const { data } of blocksIn(sketches.get(section.id) ?? [])) {
      if (!saysAnything(data)) continue;
      trashed.isMissed = true;
      trashed.says.push(saidByBlock(data));
    }
  }
  return found
    .filter(({ isMissed }) => isMissed)
    .map(({ section, says }) => ({ ...section, words: fingerprint(JSON.stringify(says)) }));
}

const SECTION_SAYS = { ...SECTION_DEFAULTS, title: '', keyStatement: '' };
/** Whether a block is collapsed is nothing that it says. */
const BLOCK_SAYS = { type: BLOCK_DEFAULTS.type, checked: BLOCK_DEFAULTS.checked, text: '' };

function saidByBlock(data: LoroMap): object {
  const { value, unreadable } = readFields<BlockValues>(data, blockFields, BLOCK_DEFAULTS);
  const text = readTexts(data, ['text']);
  return said(BLOCK_SAYS, {
    ...value,
    ...text.texts,
    unreadable: [...unreadable, ...text.unreadable],
  });
}

/**
 * Whatever stands at its default is left out, so that a field that a later version adds makes a
 * difference only where somebody has used it. What nobody can read here is still something.
 */
function said<Value extends object>(
  defaults: Value,
  value: Value & { readonly unreadable: readonly PropertyKey[] },
): object {
  const says: Partial<Record<keyof Value, unknown>> = {};
  for (const field of Object.keys(defaults) as (keyof Value)[]) {
    if (value.unreadable.includes(field)) says[field] = null;
    else if (value[field] !== defaults[field]) says[field] = value[field];
  }
  return says;
}

/** In an order that is the same everywhere. Without recursion: others can nest them very deep. */
function blocksIn(roots: readonly LoroTreeNode[]): readonly LoroTreeNode[] {
  const found: LoroTreeNode[] = [];
  const next = roots.flatMap((root) => root.children() ?? []);
  for (let at = next.pop(); at !== undefined; at = next.pop()) {
    found.push(at);
    for (const child of at.children() ?? []) next.push(child);
  }
  return found;
}

const inOneLine = (text: string): string => text.split(/\s+/).filter(Boolean).join(' ');

/** Whether a section holds its title from its birth and nothing else, so that nobody misses it. */
function isAsBorn(section: Section): boolean {
  return (
    section.born !== null &&
    inOneLine(section.title) === inOneLine(section.born.title) &&
    inOneLine(section.keyStatement) === '' &&
    section.unreadable.length === 0 &&
    (Object.keys(SECTION_DEFAULTS) as (keyof SectionValues)[]).every(
      (field) => section[field] === SECTION_DEFAULTS[field],
    )
  );
}

const timeOf = (date: string | undefined | null): number | null =>
  date === undefined || date === null ? null : Date.parse(date);
const toDate = (time: number): string => new Date(time).toISOString();
