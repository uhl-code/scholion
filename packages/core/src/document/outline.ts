// The outline as it is now: what readers, numbering and views take (docs/tech/data-model.md).
import type { LoroDoc } from 'loro-crdt';
import {
  NO_RECORDS,
  SECTION_DEFAULTS,
  SECTION_TEXTS,
  sectionFields,
  type Deletion,
  type Purge,
  type SectionId,
  type SectionRecords,
  sectionRecords,
  type SectionText,
  type SectionValues,
} from '../schema/section.ts';
import type { TreeNodeId } from '../schema/values.ts';
import { readFields, readTexts } from './fields.ts';
import { outlineNodes, type SectionNode } from './outline-nodes.ts';

export interface Section extends SectionValues, SectionRecords {
  readonly id: SectionId;
  /** Its node in Loro's tree. */
  readonly node: TreeNodeId;
  /** The section it is in; `null` at the top of the outline, the trash or the nursery. */
  readonly parent: SectionId | null;
  /** How many sections it is in: 0 at the top. */
  readonly level: number;
  readonly title: string;
  readonly keyStatement: string;
  /**
   * Since when the trash has it, and whether it has left the trash: only for what lies directly
   * under one of the two hidden nodes, and not known for all of it.
   */
  readonly deleted: Deletion | null;
  readonly purged: Purge | null;
  /** They have their default here and stay in the document until the author changes them. */
  readonly unreadable: readonly (keyof SectionValues | keyof SectionRecords | SectionText)[];
}

/** Each list in document order, a section before those in it. */
export interface Outline {
  readonly sections: readonly Section[];
  /** What was deleted, with the sections in it. */
  readonly trash: readonly Section[];
  /** Sections whose creation was undone. */
  readonly withdrawn: readonly Section[];
}

export function readOutline(doc: LoroDoc): Outline {
  const all = outlineNodes(doc).sections.map((node) => ({ area: node.area, is: read(node) }));
  const inArea = (area: SectionNode['area']): Section[] =>
    all.filter((section) => section.area === area).map(({ is }) => is);
  return { sections: inArea('outline'), trash: inArea('trash'), withdrawn: inArea('nursery') };
}

function read({ node, id, area, parent, level }: SectionNode): Section {
  const { data } = node;
  const values = readFields<SectionValues>(data, sectionFields, SECTION_DEFAULTS);
  const records = readFields<SectionRecords>(data, sectionRecords, NO_RECORDS);
  const words = readTexts(data, SECTION_TEXTS);
  // A move on another device can win over the deletion and leave both where they mean nothing.
  const isAway = area !== 'outline' && level === 0;
  return {
    ...values.value,
    ...words.texts,
    ...records.value,
    deleted: isAway ? records.value.deleted : null,
    purged: isAway ? records.value.purged : null,
    id,
    node: node.id,
    parent: parent?.id ?? null,
    level,
    unreadable: [...values.unreadable, ...records.unreadable, ...words.unreadable],
  };
}

/** A section that has to leave a withdrawn one, and where it goes: to the end of `to`. */
export interface Stranded {
  readonly section: SectionId;
  readonly from: SectionId;
  readonly to: SectionId | null;
}

/**
 * The sections in withdrawn ones. Nobody undid their creation: another device put them there, or
 * moved them. Each goes to the section in which the withdrawn one was born, or to the nearest one
 * up that chain that is in the outline, or to the top (M00-10e).
 */
export function strandedSections({ sections, trash, withdrawn }: Outline): readonly Stranded[] {
  const inOutline = new Set(sections.map(({ id }) => id));
  const born = new Map([...sections, ...trash, ...withdrawn].map(({ id, born }) => [id, born]));
  /** Found once for every section on a chain, because a forged one can be long. */
  const homes = new Map<SectionId, SectionId | null>();
  const home = (from: SectionId): SectionId | null => {
    const chain = new Set<SectionId>();
    let at: SectionId | null = from;
    // Births point to sections that were there before; only a forged chain comes back to itself.
    while (at !== null && !homes.has(at) && !inOutline.has(at) && !chain.has(at)) {
      chain.add(at);
      at = born.get(at)?.parent ?? null;
    }
    const to =
      at === null || chain.has(at) ? null : inOutline.has(at) ? at : (homes.get(at) ?? null);
    for (const id of chain) homes.set(id, to);
    return to;
  };
  return withdrawn.flatMap(({ id, parent, level }) =>
    level === 1 && parent !== null ? [{ section: id, from: parent, to: home(parent) }] : [],
  );
}
