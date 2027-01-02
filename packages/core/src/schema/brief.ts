// What a piece of writing must achieve, and within which limits (docs/tech/data-model.md#meta-and-brief).
import { z } from 'zod';
import { catalogId } from './values.ts';

// Zod would otherwise try `new Function`, which the CSP of the app refuses (ADR-0012).
z.config({ jitless: true });

/** The fields of the map `brief` whose words two devices can edit at the same time. */
export const BRIEF_TEXTS = ['question', 'thesis', 'scope'] as const;
export type BriefText = (typeof BRIEF_TEXTS)[number];

/** The fields of the map `brief` that hold one value each. */
export const briefFields = {
  audience: z.string(),
  deadline: z.iso.date(),
  wordLimit: z.int().positive(),
  wordLimitCountsFootnotes: z.boolean(),
  pageLimit: z.int().positive(),
  citationStyleId: catalogId,
  templateId: catalogId,
  numberingScheme: catalogId,
};

/** `null` is what the author has not said. */
export interface BriefValues {
  readonly audience: string | null;
  /** A day without a time, `2027-03-15`. */
  readonly deadline: string | null;
  readonly wordLimit: number | null;
  readonly wordLimitCountsFootnotes: boolean;
  readonly pageLimit: number | null;
  readonly citationStyleId: string | null;
  readonly templateId: string | null;
  readonly numberingScheme: string | null;
}

export type Brief = BriefValues & Readonly<Record<BriefText, string>>;

/** What a field means that is missing or cannot be read. */
export const BRIEF_DEFAULTS: BriefValues = {
  audience: null,
  deadline: null,
  wordLimit: null,
  wordLimitCountsFootnotes: true,
  pageLimit: null,
  citationStyleId: null,
  templateId: null,
  numberingScheme: null,
};
