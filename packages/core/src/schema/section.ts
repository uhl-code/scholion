// What a section of the outline holds (docs/tech/data-model.md#the-outline-in-loro).
import { z } from 'zod';
import { type Id, isId } from '../id.ts';
import { MAX_LENGTH, type TreeNodeId, treeNodeId } from './values.ts';

// Zod would otherwise try `new Function`, which the CSP of the app refuses (ADR-0012).
z.config({ jitless: true });

export type SectionId = Id<'sec'>;

export const SECTION_KINDS = ['section', 'frontmatter', 'appendix'] as const;
export const SECTION_STATUSES = ['idea', 'sketched', 'drafted', 'revised', 'final'] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];
export type SectionStatus = (typeof SECTION_STATUSES)[number];

/** The fields that hold one value each and that the author changes. */
export const sectionFields = {
  kind: z.enum(SECTION_KINDS),
  status: z.enum(SECTION_STATUSES),
  targetWords: z.int().positive(),
  numberingOverride: z.string(),
};

export interface SectionValues {
  readonly kind: SectionKind;
  readonly status: SectionStatus;
  readonly targetWords: number | null;
  /** In place of the number the section would get, such as "Exkurs". */
  readonly numberingOverride: string | null;
}

export const SECTION_DEFAULTS: SectionValues = {
  kind: 'section',
  status: 'idea',
  targetWords: null,
  numberingOverride: null,
};

/** The fields that hold a text, which two devices can write at the same time. */
export const SECTION_TEXTS = ['title', 'keyStatement'] as const;
export type SectionText = (typeof SECTION_TEXTS)[number];

/** Where a section was born and with which title: written once, in the commit of its birth. */
export interface Birth {
  readonly parent: SectionId | null;
  readonly title: string;
}

/** The fields that commands write beside the author's own, each at one occasion. */
export const sectionRecords = {
  deletedAt: z.iso.datetime(),
  born: z.object({
    parent: z.custom<SectionId>((value) => isId(value, 'sec')).nullable(),
    title: z.string().max(MAX_LENGTH),
  }),
  sketch: treeNodeId,
};

export interface SectionRecords {
  readonly deletedAt: string | null;
  readonly born: Birth | null;
  /** The node of the tree `sketch` that holds its blocks. */
  readonly sketch: TreeNodeId | null;
}

export const NO_RECORDS: SectionRecords = { deletedAt: null, born: null, sketch: null };
