// The command layer's undo for the outline, as M01 will build it (docs/tech/data-model.md,
// Commands): Loro's UndoManager with the configuration the spec names, one undo group per command,
// and results that name the command undone or redone, for the undo toast of APP-09.
import { UndoManager } from 'loro-crdt';
import { type Outline, SYSTEM_ORIGIN } from './outline.ts';

/** Commits of one device closer together than this merge into one undo step (data-model.md). */
export const MERGE_INTERVAL_MS = 500;

const COMMAND_ORIGIN = 'cmd:';

export type UndoResult =
  | { readonly kind: 'undone' | 'redone'; readonly command: string }
  | { readonly kind: 'nothing' }
  | { readonly kind: 'failed'; readonly error: string };

export class History {
  readonly outline: Outline;
  readonly #manager: UndoManager;
  /** The command of the step that the running undo() or redo() performs, from onPop. */
  #performed: string | undefined;

  constructor(outline: Outline) {
    this.outline = outline;
    this.#manager = new UndoManager(outline.doc, {
      mergeInterval: MERGE_INTERVAL_MS,
      excludeOriginPrefixes: [SYSTEM_ORIGIN],
      // A step keeps the value of its first push. A command's commit names the command in its
      // origin; the step that undo or redo pushes onto the other stack has no origin, and Loro pops
      // the step it comes from just before, so it takes that step's name.
      onPush: (_isUndo, _range, event) => {
        const origin = event?.origin;
        const command = origin?.startsWith(COMMAND_ORIGIN)
          ? origin.slice(COMMAND_ORIGIN.length)
          : (this.#performed ?? 'unknown');
        return { value: command, cursors: [] };
      },
      onPop: (_isUndo, { value }) => {
        this.#performed = typeof value === 'string' ? value : 'unknown';
      },
    });
  }

  /**
   * Runs a command as one undo step. Each command opens a group of its own: within the merge
   * interval Loro merges a commit made after a group into that group, so a command without one
   * would be undone together with the command before it.
   */
  run<T>(command: (outline: Outline) => T): T {
    this.#manager.groupStart();
    try {
      return command(this.outline);
    } finally {
      this.#manager.groupEnd();
    }
  }

  undo(): UndoResult {
    return this.#perform('undone');
  }

  redo(): UndoResult {
    return this.#perform('redone');
  }

  free(): void {
    this.#manager.free();
  }

  #perform(kind: 'undone' | 'redone'): UndoResult {
    this.#takePerformed();
    try {
      // Loro skips steps that remote changes left without effect and performs the first one that
      // has some; onPop reports only that one. Its boolean result does not say whether a step was
      // performed, so the result follows onPop.
      if (kind === 'undone') this.#manager.undo();
      else this.#manager.redo();
    } catch (error) {
      // Loro throws, without changing the document, when a step would recreate a container of a
      // type this version does not know; the app reports it instead of crashing.
      return { kind: 'failed', error: String(error) };
    }
    const command = this.#takePerformed();
    return command === undefined ? { kind: 'nothing' } : { kind, command };
  }

  /** The command onPop reported since the last call, read once. */
  #takePerformed(): string | undefined {
    const command = this.#performed;
    this.#performed = undefined;
    return command;
  }
}
