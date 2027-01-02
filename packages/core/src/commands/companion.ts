// Who keeps places in the texts beside the commands, and gets them back with undo and redo.
import type { Value } from 'loro-crdt';
import type { Luggage } from './undo-stack.ts';

/** What is about to happen, so that the companion can tell which texts it is about. */
export type Coming =
  | { readonly kind: 'command'; readonly command: string; readonly args: unknown }
  /** With the value that came along when this step was made; `null` if nothing did. */
  | { readonly kind: 'undo' | 'redo'; readonly command: string; readonly value: Value };

/**
 * Whoever keeps places in the texts that have to come back with the words: the ledger with its
 * sentences (docs/tech/versioning.md#anchors-under-undo-sync-and-trimming).
 */
export interface Companion {
  /**
   * What the next step takes along. It is asked just before a command, undo or redo writes, and of
   * what the author types in one go only before the first letter.
   */
  readonly pack: (coming: Coming) => Luggage | undefined;
  /** After undo or redo, with what came back. What it writes is no step of its own. */
  readonly unpack: (luggage: Luggage) => void;
}
