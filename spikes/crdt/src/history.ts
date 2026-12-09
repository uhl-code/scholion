// The command layer's undo, as M01 will build it (docs/tech/data-model.md, Commands): Loro's
// UndoManager with the configuration the spec names, one undo group per command, and results that
// name the command undone or redone, for the undo toast of APP-09. Moving sections out of withdrawn
// ones after an undo or redo (Outline.rescueStranded, M00-10e) is left to the caller here; in M01
// the command layer does both. A carrier hands cursors to each step and gets them back moved when
// the step is undone or redone, so that sentence anchors follow (anchors.ts, M00-10d).
import { Cursor, type Diff, type LoroDoc, UndoManager, type Value } from 'loro-crdt';
import type { Outline } from './outline.ts';
import { SYSTEM_ORIGIN } from './outline-types.ts';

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

/** What a step carries: a value the carrier chooses, and encoded cursors. */
export interface Carried {
  readonly value: Value;
  readonly cursors: readonly Uint8Array[];
}

/**
 * Cursors that travel with the undo steps (M00-10d). Loro moves a step's cursors by the position at
 * which each was made, not by the character it names, and only by the changes made since the step
 * was pushed; so the cursors must be made just before the change that pushes the step.
 */
export interface CursorCarrier {
  /** Called just before a command, an undo or a redo changes the document. */
  take(): Carried;
  /**
   * Called after an undo or redo that changed something, with what the step carried and its cursors
   * moved to the state the step produced. Writes in a commit with an excluded origin, if at all.
   */
  give(carried: Carried): void;
}

/** What a step's value holds: the command and what the carrier gave it. */
interface StepValue {
  readonly command: string;
  readonly carried: Value;
}

function stepValue(value: Value): StepValue {
  if (typeof value === 'object' && value !== null && 'command' in value) {
    const { command, carried } = value as Record<string, Value>;
    if (typeof command === 'string') return { command, carried: carried ?? null };
  }
  return { command: 'unknown', carried: null };
}

/** A step as onPop reports it. */
interface Popped {
  readonly value: StepValue;
  readonly cursors: readonly Uint8Array[];
}

export class History<S extends { readonly doc: LoroDoc } = Outline> {
  readonly subject: S;
  readonly #manager: UndoManager;
  readonly #carrier: CursorCarrier | undefined;
  /** What the carrier gave for the step that the running command, undo or redo pushes. */
  #carry: Carried | undefined;
  /** The step that the running undo() or redo() performs, from onPop. */
  #performed: Popped | undefined;

  constructor(subject: S, carrier?: CursorCarrier) {
    this.subject = subject;
    this.#carrier = carrier;
    this.#manager = new UndoManager(subject.doc, {
      mergeInterval: MERGE_INTERVAL_MS,
      excludeOriginPrefixes: [SYSTEM_ORIGIN],
      // A step keeps the value of its first push. A command's commit names the command in its
      // origin; the step that undo or redo pushes onto the other stack has no origin, and Loro pops
      // the step it comes from just before, so it takes that step's name.
      onPush: (_isUndo, _range, event) => {
        const origin = event?.origin;
        const command = origin?.startsWith(COMMAND_ORIGIN)
          ? origin.slice(COMMAND_ORIGIN.length)
          : (this.#performed?.value.command ?? 'unknown');
        const value: StepValue = { command, carried: this.#carry?.value ?? null };
        // Decoded afresh for every push: Loro may push more than once for one step.
        const cursors = (this.#carry?.cursors ?? []).map((bytes) => Cursor.decode(bytes));
        return { value: { ...value }, cursors };
      },
      onPop: (_isUndo, { value, cursors }) => {
        this.#performed = {
          value: stepValue(value),
          cursors: cursors.map((cursor) => cursor.encode()),
        };
      },
    });
  }

  /**
   * Runs a command as one undo step. Each command opens a group of its own: within the merge
   * interval Loro merges a commit made after a group into that group, so a command without one
   * would be undone together with the command before it.
   */
  run<T>(command: (subject: S) => T): T {
    this.#carry = this.#carrier?.take();
    this.#manager.groupStart();
    try {
      return command(this.subject);
    } finally {
      this.#manager.groupEnd();
      this.#carry = undefined;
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
    const { doc } = this.subject;
    for (;;) {
      this.#takePerformed();
      // The step this undo or redo pushes onto the other stack carries cursors of this state.
      this.#carry = this.#carrier?.take();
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
      } finally {
        this.#carry = undefined;
      }
      const performed = this.#takePerformed();
      if (performed === undefined) return { kind: 'nothing' };
      // The diff between the versions, not the events: Loro reports deleting a key that is not
      // there as a change, while the diff compares the states (M00-10e). It covers only the
      // operations of this step: 0.1 ms (median) in a document of 300 pages, in Node on the laptop.
      // Taken before the carrier writes, which is no part of the step.
      if (doc.diff(before, doc.frontiers(), false).some(([, diff]) => changes(diff))) {
        this.#carrier?.give({ value: performed.value.carried, cursors: performed.cursors });
        return { kind, command: performed.value.command };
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

  /** The step onPop reported since the last call, read once. */
  #takePerformed(): Popped | undefined {
    const performed = this.#performed;
    this.#performed = undefined;
    return performed;
  }
}
