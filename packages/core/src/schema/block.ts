// What a block of a sketch holds (docs/tech/data-model.md#sketches-in-loro).
import { z } from 'zod';
import type { Id } from '../id.ts';

// Zod would otherwise try `new Function`, which the CSP of the app refuses (ADR-0012).
z.config({ jitless: true });

export type BlockId = Id<'blk'>;

export const BLOCK_TYPES = [
  ...(['thought', 'question', 'claim', 'pro', 'contra', 'evidence', 'definition'] as const),
  ...(['example', 'quote', 'formula', 'todo', 'note', 'embed', 'ink'] as const),
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

/** The fields that hold one value each. */
export const blockFields = {
  type: z.enum(BLOCK_TYPES),
  checked: z.boolean(),
  collapsed: z.boolean(),
};

export interface BlockValues {
  readonly type: BlockType;
  readonly checked: boolean;
  readonly collapsed: boolean;
}

export const BLOCK_DEFAULTS: BlockValues = { type: 'thought', checked: false, collapsed: false };

/**
 * How deep blocks stand in each other. Nobody nests them deeper, and drawing what a faulty or
 * hostile program does would overflow, so whatever is deeper is read side by side (M00-11l).
 */
export const MAX_DEPTH = 100;
