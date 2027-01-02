// What a command is: a named change that the author can undo, or that somebody else proposes
// (docs/tech/data-model.md#commands).
import type { LoroDoc } from 'loro-crdt';
import type { z } from 'zod';
import type { Environment } from '../environment.ts';
import type { Result } from '../result.ts';
import type { Typed } from './typing.ts';

/** Who may call a command; the MCP server calls only what is declared safe for it. */
export type Caller = 'ui' | 'mcp-propose' | 'mcp-apply';

/** Where a change comes from: `ui` are the author's own hands. */
export type Source = 'ui' | 'ai' | 'mcp' | 'external' | 'sync' | 'import' | 'template';

/** What a command works with. */
export interface Work {
  readonly doc: LoroDoc;
  readonly environment: Environment;
  /** Whether no block of the project has this ID; from now on one has it. */
  readonly takeBlockId: (id: string) => boolean;
}

/**
 * A command checks everything before it writes: one that fails has written nothing. It never
 * commits; the command layer does.
 */
export interface Command<Args, Value, Failure, Prepared = undefined> {
  /** The area and what it does, `outline.moveSection`: the origin of its commit. */
  readonly name: `${string}.${string}`;
  readonly args: z.ZodType<Args>;
  readonly callers: readonly Caller[];
  /**
   * Makes or repairs what the change needs, in a commit that undo leaves out: a new section or
   * block, a text or list that is missing, an ID. Undoing the author's change must never delete
   * anything that another device can have written into meanwhile.
   */
  readonly prepare?: (work: Work, args: Args) => Result<Prepared, Failure>;
  /** The author's change. What writes nothing is no step to undo. */
  readonly run: (work: Work, args: Args, prepared: Prepared) => Result<Value, Failure>;
  /** What was typed and where, for a command that can be a part of a typing step. */
  readonly typed?: (args: Args, prepared: Prepared) => Typed | undefined;
}

/** Gives the types of a command from its parts. */
export const command = <Args, Value, Failure, Prepared = undefined>(
  spec: Command<Args, Value, Failure, Prepared>,
): Command<Args, Value, Failure, Prepared> => spec;
