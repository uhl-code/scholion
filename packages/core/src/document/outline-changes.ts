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
import { ensureText, writeFields } from './fields.ts';
import {
  ensureHiddenNodes,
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
  | { readonly code: 'inside-itself' };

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
  ensureHiddenNodes(doc);
  const nodes = outlineNodes(doc);
  const id = createId('sec', environment, (taken) => nodes.byId.has(taken));
  const { data } = outlineTree(doc).createNode(theHidden(doc, 'nursery', nodes).id);
  data.set('id', id);
  for (const field of SECTION_TEXTS) ensureText(data, field);
  ensureText(data, 'title').insert(0, born.title);
  data.set('born', sectionRecords.born.parse(born));
  data.set('sketch', makeSketchRoot(doc, id).id);
  return id;
}

/** Puts a section into the outline or to another place in it: for creating, moving, restoring. */
export function placeSection(doc: LoroDoc, id: SectionId, { parent, index }: Place): Changed {
  const nodes = outlineNodes(doc);
  const section = nodes.byId.get(id);
  if (section === undefined) return failure({ code: 'no-such-section', id });
  const into = parent === null ? null : (nodes.byId.get(parent) ?? null);
  if (parent !== null && into === null) return failure({ code: 'no-such-section', id: parent });
  for (let up = into; up !== null; up = up.parent) {
    if (up === section) return failure({ code: 'inside-itself' });
  }
  if (into !== null && into.area !== 'outline') {
    return failure({ code: 'not-in-outline', id: into.id });
  }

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
  keepId(section);
  return success(true);
}

/**
 * Deletes a section: moves it into the trash and dates that. Nothing that undo takes back may make
 * the trash node, so a command layer that opens a damaged document calls `ensureHiddenNodes` first.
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
  keepId(section);
  return success(true);
}

/** Changes what a section says about itself. */
export function writeSection(
  doc: LoroDoc,
  id: SectionId,
  changes: Partial<SectionValues>,
): Changed {
  const section = outlineNodes(doc).byId.get(id);
  if (section === undefined) return failure({ code: 'no-such-section', id });
  const before = doc.opCount();
  writeFields<SectionValues>(section.node.data, sectionFields, SECTION_DEFAULTS, changes);
  const isChanged = doc.opCount() > before;
  if (isChanged) keepId(section);
  return success(isChanged);
}

/** A text of a section, for writing into it. */
export function sectionText(
  doc: LoroDoc,
  id: SectionId,
  field: SectionText,
): Result<LoroText, OutlineFailure> {
  const section = outlineNodes(doc).byId.get(id);
  if (section === undefined) return failure({ code: 'no-such-section', id });
  keepId(section);
  return success(ensureText(section.node.data, field));
}

/**
 * Moves the sections inside withdrawn ones back into the outline: after every undo, redo and import
 * of updates, in a commit that undo leaves out. Where each goes is settled before the first moves.
 */
export function rescueStranded(doc: LoroDoc): readonly Stranded[] {
  const stranded = strandedSections(readOutline(doc));
  for (const { section, to } of stranded) {
    placeSection(doc, section, { parent: to, index: Infinity });
  }
  return stranded;
}

const writeRecords = (node: LoroTreeNode, changes: Partial<SectionRecords>): void => {
  writeFields<SectionRecords>(node.data, sectionRecords, NO_RECORDS, changes);
};

/** Stores the stand-in for an ID that is missing or taken, with the change the author makes. */
function keepId({ node, id }: SectionNode): void {
  if (node.data.get('id') !== id) node.data.set('id', id);
}

function theHidden(doc: LoroDoc, kind: 'trash' | 'nursery', nodes: OutlineNodes): LoroTreeNode {
  const node = hiddenNode(doc, kind, nodes);
  if (node === undefined) throw new Error(`The outline has no ${kind} node: ensureHiddenNodes`);
  return node;
}
