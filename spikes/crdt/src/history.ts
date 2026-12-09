// The command layer's undo for the outline, as M01 will build it (docs/tech/data-model.md,
// Commands): Loro's UndoManager with the configuration the spec names, one undo group per command,
// and results that name the command undone or redone, for the undo toast of APP-09. Moving sections
// out of withdrawn ones after an undo or redo (Outline.rescueStranded, M00-10e) is left to the
// caller here; in M01 the command layer does both.
import { type Diff, UndoManager } from 'loro-crdt';
import { type Outline, SYSTEM_ORIGIN } from './outline.ts';

/** Commits of one device closer together than this merge into one undo step (data-model.md). */
export const MERGE_INTERVAL_MS = 500;

const COMMAND_ORIGIN = 'cmd:';

/** Whether a diff between two versions changes anything a user could see. */
function changes(diff: Diff): boolean {
  switch (diff.type) {
    case 'map':
      return Object.keys(diff.updated).length > 0;
    case 'text':
    case 'list':
      return diff.diff.some((delta) => !('retain' in delta) || delta.attributes !== undefined);
    case 'tree':
      return diff.diff.some(
        (item) =>
          item.action !== 'move' || item.parent !== item.oldParent || item.index !== item.oldIndex,
      );
    case 'counter':
      return diff.increment !== 0;
  }
}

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
    const { doc } = this.outline;
    for (;;) {
      this.#takePerformed();
      const before = doc.frontiers();
      try {
        // Loro skips steps that remote changes left without effect and performs the first one
        // that has some; onPop reports only that one. Its boolean result does not say whether a
        // step was performed, so the result follows onPop.
        if (kind === 'undone') this.#manager.undo();
        else this.#manager.redo();
      } catch (error) {
        // Loro throws, without changing the document, when a step would recreate a container of
        // a type this version does not know; the app reports it instead of crashing.
        return { kind: 'failed', error: String(error) };
      }
      const command = this.#takePerformed();
      if (command === undefined) return { kind: 'nothing' };
      // The diff between the versions, not the events: Loro reports deleting a key that is not
      // there as a change, while the diff compares the states (M00-10e). It covers only the
      // operations of this step: 0.1 ms (median) in a document of 300 pages, in Node on the laptop.
      if (doc.diff(before, doc.frontiers(), false).some(([, diff]) => changes(diff))) {
        return { kind, command };
      }
      // A step that changed nothing (M00-10e): one that a later commit of this device with an
      // excluded origin left without effect, such as rescueStranded() moving the section the step
      // moved, which Loro performs without writing anything; or one whose remaining operations
      // change nothing, such as deleting `deletedAt` where the other device has deleted it since.
      // Loro does not skip them, but reports them through onPop. They are passed over like steps
      // that remote changes left without effect, so that the result never names a command that
      // changed nothing.
    }
  }

  /** The command onPop reported since the last call, read once. */
  #takePerformed(): string | undefined {
    const command = this.#performed;
    this.#performed = undefined;
    return command;
  }
}
