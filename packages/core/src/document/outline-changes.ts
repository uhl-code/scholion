// What commands do to the outline. Nothing here commits: the command layer does, because a command
// is one commit, and one that undo leaves out comes first where something is born (M01-02).
import type { LoroDoc, LoroText, LoroTreeNode } from 'loro-crdt';
import type { Environment } from '../environment.ts';
import { createId } from '../id.ts';
import { failure, type Result, success } from '../result.ts';
import {
  type Birth,
  NO_RECORDS,
  SECTION_DEFAULTS,
  SECTION_TEXTS,
  sectionFields,
  type SectionId,
  type SectionRecords,
  sectionRecords,
  type SectionText,
  type SectionValues,
} from '../schema/section.ts';
import {
  type Changes,
  ensureText,
  isLockedText,
  readTexts,
  textIn,
  writeFields,
} from './fields.ts';
import {
  ensureHiddenNodes,
  hasStranded,
  hiddenNode,
  outlineNodes,
  type OutlineNodes,
  type SectionNode,
} from './outline-nodes.ts';
import { readOutline, type Stranded, strandedSections } from './outline.ts';
import { makeSketchRoot } from './sketch-nodes.ts';
import { outlineTree } from './trees.ts';

/** Where a section goes: as the `index`-th in `parent`, or at the top of the outline. */
export interface Place {
  readonly parent: SectionId | null;
  /** Counted without the section itself; whatever is too large means the end. */
  readonly index: number;
}

/** Another device can have changed the outline since the author saw it. */
export type OutlineFailure =
  | { readonly code: 'no-such-section'; readonly id: SectionId }
  /** It was deleted or withdrawn, or is in such a section. */
  | { readonly code: 'not-in-outline'; readonly id: SectionId }
  | { readonly code: 'inside-itself' }
  /** Something that this version cannot show is in place of the text. */
  | { readonly code: 'locked'; readonly id: SectionId };

/** Whether anything was written: a command that changes nothing is no step to undo. */
export type Changed = Result<boolean, OutlineFailure>;

/**
 * First half of creating a section: it comes into being under the nursery node. The caller commits
 * with an origin that undo leaves out, and then places the section. Undoing takes back the place
 * alone, and what another device has written into the section meanwhile is not lost (M00-10c).
 */
export function bearSection(
  doc: LoroDoc,
  born: Birth,
  environment: Pick<Environment, 'randomBytes'>,
): SectionId {
  const birth = sectionRecords.born.parse(born);
  ensureHiddenNodes(doc);
  const nodes = outlineNodes(doc);
  const id = createId('sec', environment, (taken) => nodes.byId.has(taken));
  const { data } = outlineTree(doc).createNode(theHidden(doc, 'nursery', nodes).id);
  data.set('id', id);
  for (const field of SECTION_TEXTS) ensureText(data, field);
  textIn(data, 'title').insert(0, birth.title);
  data.set('born', birth);
  data.set('sketch', makeSketchRoot(doc, id).id);
  return id;
}

/** The section that another one may go into; `null` is the top of the outline. */
function findParent(
  { byId }: OutlineNodes,
  parent: SectionId | null,
  moving?: SectionNode,
): Result<SectionNode | null, OutlineFailure> {
  if (parent === null) return success(null);
  const into = byId.get(parent);
  if (into === undefined) return failure({ code: 'no-such-section', id: parent });
  for (let up: SectionNode | null = into; up !== null; up = up.parent) {
    if (up === moving) return failure({ code: 'inside-itself' });
  }
  return into.area === 'outline' ? success(into) : failure({ code: 'not-in-outline', id: parent });
}

/**
 * Whether a section can go there, a new one if there is no `id`, and in which area it is now: asked
 * before anything is written.
 */
export function checkPlace(
  doc: LoroDoc,
  parent: SectionId | null,
  id?: SectionId,
): Result<SectionNode['area'] | undefined, OutlineFailure> {
  const nodes = outlineNodes(doc);
  const section = id === undefined ? undefined : nodes.byId.get(id);
  if (id !== undefined && section === undefined) return failure({ code: 'no-such-section', id });
  const into = findParent(nodes, parent, section);
  return into.ok ? success(section?.area) : into;
}

/** Puts a section into the outline or to another place in it: for creating, moving, restoring. */
export function placeSection(doc: LoroDoc, id: SectionId, { parent, index }: Place): Changed {
  const nodes = outlineNodes(doc);
  const section = nodes.byId.get(id);
  if (section === undefined) return failure({ code: 'no-such-section', id });
  const found = findParent(nodes, parent, section);
  if (!found.ok) return found;
  const into = found.value;

  const siblings = nodes.sections.filter((at) => at.area === 'outline' && at.parent === into);
  const others = siblings.filter((sibling) => sibling !== section);
  const at = Math.min(Math.max(Math.trunc(index), 0), others.length);
  if (siblings.indexOf(section) === at) return success(false);

  const tree = outlineTree(doc);
  // Loro counts the hidden nodes too, which stand among the sections at the top.
  const inLoro = (into === null ? tree.roots() : (into.node.children() ?? []))
    .map((node) => node.id)
    .filter((node) => node !== section.node.id);
  const before = others[at];
  const position = before === undefined ? inLoro.length : inLoro.indexOf(before.node.id);
  tree.move(section.node.id, into?.node.id, position);
  if (section.area === 'trash') writeRecords(section.node, { deletedAt: null });
  return success(true);
}

/**
 * Deletes a section: moves it into the trash and dates that. Nothing that undo takes back may make
 * the trash node or put it back to the top, so the caller runs `ensureHiddenNodes` first, in a
 * commit that undo leaves out: a change from elsewhere can have damaged the outline at any time.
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
  writeRecords(section.node, { deletedAt: new Date(now()).toISOString() });
  return success(true);
}

/** Changes what a section says about itself. */
export function writeSection(
  doc: LoroDoc,
  id: SectionId,
  changes: Changes<SectionValues>,
): Changed {
  const section = outlineNodes(doc).byId.get(id);
  if (section === undefined) return failure({ code: 'no-such-section', id });
  const before = doc.opCount();
  writeFields<SectionValues>(section.node.data, sectionFields, SECTION_DEFAULTS, changes);
  return success(doc.opCount() > before);
}

/**
 * Brings a section into the form that commands rely on, before the author changes it and in a
 * commit that undo leaves out: stores the stand-in for an ID that is missing or taken, and makes the
 * texts that are missing. Only a faulty program leaves a section without them.
 */
export function repairSection(doc: LoroDoc, id: SectionId): Changed {
  const section = outlineNodes(doc).byId.get(id);
  if (section === undefined) return failure({ code: 'no-such-section', id });
  const before = doc.opCount();
  repair(section);
  return success(doc.opCount() > before);
}

function repair({ id, node: { data } }: SectionNode): void {
  if (data.get('id') !== id) data.set('id', id);
  for (const field of SECTION_TEXTS) if (!isLockedText(data, field)) ensureText(data, field);
}

/**
 * A text of a section, for writing into it. The section is repaired first, and not even that is done
 * unless what the text says now is `right`. All in one, because finding a section takes longer than
 * anything else that a key does here.
 */
export function sectionText<Failure = never>(
  doc: LoroDoc,
  id: SectionId,
  field: SectionText,
  isRight: (words: string) => Result<null, Failure> = () => success(null),
): Result<LoroText, OutlineFailure | Failure> {
  const section = outlineNodes(doc).byId.get(id);
  if (section === undefined) return failure({ code: 'no-such-section', id });
  const { data } = section.node;
  if (isLockedText(data, field)) return failure({ code: 'locked', id });
  const checked = isRight(readTexts(data, [field]).texts[field]);
  if (!checked.ok) return checked;
  repair(section);
  return success(textIn(data, field));
}

/**
 * Moves the sections inside withdrawn ones back into the outline: after every undo, redo and import
 * of updates, in a commit that undo leaves out. Where each goes is settled before the first moves.
 * There are hardly ever any, so this looks for them before it reads the outline.
 */
export function rescueStranded(doc: LoroDoc): readonly Stranded[] {
  if (!hasStranded(doc)) return [];
  const { byId } = outlineNodes(doc);
  const stranded = strandedSections(readOutline(doc));
  const tree = outlineTree(doc);
  for (const { section, to } of stranded) {
    const node = byId.get(section)?.node.id;
    // Without an index it goes to the end.
    if (node !== undefined) tree.move(node, to === null ? undefined : byId.get(to)?.node.id);
  }
  return stranded;
}

const writeRecords = (node: LoroTreeNode, changes: Partial<SectionRecords>): void => {
  writeFields<SectionRecords>(node.data, sectionRecords, NO_RECORDS, changes);
};

function theHidden(doc: LoroDoc, kind: 'trash' | 'nursery', nodes: OutlineNodes): LoroTreeNode {
  const node = hiddenNode(doc, kind, nodes);
  if (node === undefined) throw new Error(`The outline has no ${kind} node: ensureHiddenNodes`);
  return node;
}
