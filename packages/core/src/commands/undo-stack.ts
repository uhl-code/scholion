// Undo and redo of this device's changes (APP-09), on Loro's undo manager. Each step carries the name
// of its command. Steps that change nothing any more are passed over, so that undo never claims to
// have done something that nobody sees (ADR-0003, M00-10c, M00-10e).
import { type Diff, type LoroDoc, UndoManager } from 'loro-crdt';

/** Commits whose origin begins with this are no steps, and leave what redo brings back. */
export const SYSTEM = 'sys:';

/** Loro keeps 100 by itself, which a hundred words of typing use up. */
export const MAX_STEPS = 1_000;

type Frontiers = ReturnType<LoroDoc['frontiers']>;

export type UndoResult =
  { readonly kind: 'undone' | 'redone'; readonly command: string } | { readonly kind: 'nothing' };

export class UndoStack {
  readonly #doc: LoroDoc;
  readonly #manager: UndoManager;
  #isOpen = false;
  /** The command whose step the running undo or redo performs. */
  #performed: string | undefined;

  constructor(doc: LoroDoc) {
    this.#doc = doc;
    this.#manager = new UndoManager(doc, {
      // Nothing merges by time: every command is in a group.
      mergeInterval: 0,
      maxUndoSteps: MAX_STEPS,
      excludeOriginPrefixes: [SYSTEM],
      // The step that undo or redo puts on the other stack names no command. Loro has just taken
      // the one it comes from.
      onPush: (_isUndo, _range, event) => ({
        value: this.#performed ?? event?.origin ?? '',
        cursors: [],
      }),
      onPop: (_isUndo, { value }) => {
        this.#performed = typeof value === 'string' ? value : '';
      },
    });
  }

  get canUndo(): boolean {
    return this.#manager.canUndo();
  }

  get canRedo(): boolean {
    return this.#manager.canRedo();
  }

  /** What is committed until `close` is one step. */
  open(): void {
    this.close();
    this.#manager.groupStart();
    this.#isOpen = true;
  }

  close(): void {
    if (this.#isOpen) this.#manager.groupEnd();
    this.#isOpen = false;
  }

  perform(kind: 'undo' | 'redo'): UndoResult {
    this.close();
    for (;;) {
      this.#performed = undefined;
      const before = this.#doc.frontiers();
      try {
        this.#manager[kind]();
        // Set by `onPop` meanwhile, which the compiler cannot see.
        const command = this.#performed as string | undefined;
        // What undo returns does not tell whether there was a step.
        if (command === undefined) return { kind: 'nothing' };
        if (isVisible(this.#doc, before)) {
          return { kind: kind === 'undo' ? 'undone' : 'redone', command };
        }
      } finally {
        this.#performed = undefined;
      }
    }
  }

  clear(): void {
    this.close();
    this.#manager.clear();
  }

  free(): void {
    this.#manager.free();
  }
}

/**
 * Whether the document says anything else now than it did `before`. This compares the versions and
 * not the events, which report a field as deleted that was not there.
 */
function isVisible(doc: LoroDoc, before: Frontiers): boolean {
  const now = doc.frontiers();
  const changes = doc.diff(before, now, false).filter(([, diff]) => isChange(diff));
  if (!changes.every(([, diff]) => diff.type === 'text')) return true;
  if (changes.length === 0) return false;
  // Letters that were replaced by the same ones: then the way back reads like the way there.
  const back = new Map(doc.diff(now, before, false));
  return changes.some(([id, diff]) => JSON.stringify(diff) !== JSON.stringify(back.get(id)));
}

function isChange(diff: Diff): boolean {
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
