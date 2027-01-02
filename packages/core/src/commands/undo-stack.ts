// Undo and redo of this device's changes (APP-09), on Loro's undo manager. Each step carries the name
// of its command. Steps that change nothing any more are passed over, so that undo never claims to
// have done something that nobody sees (ADR-0003, M00-10c, M00-10e).
import { type Cursor, type Diff, type LoroDoc, UndoManager, type Value } from 'loro-crdt';

/** Commits whose origin begins with this are no steps, and leave what redo brings back. */
export const SYSTEM = 'sys:';

/** Loro keeps 100 by itself, which a hundred words of typing use up. */
export const MAX_STEPS = 1_000;

type Frontiers = ReturnType<LoroDoc['frontiers']>;
/** What Loro keeps with a step: the name of its command, and the value of its luggage. */
type StepValue = [command: string, value: Value];

/**
 * What goes with a step and comes back when the step is taken back. Loro moves the cursors along
 * with the words meanwhile, those included that the step deletes and its undo brings back.
 */
export interface Luggage {
  readonly value: Value;
  readonly cursors: readonly Cursor[];
}

/** One step that was taken back or done again. */
export interface Performed {
  /** The name of the command. */
  readonly command: string;
  /** Whether the document says anything else now. */
  readonly isVisible: boolean;
  readonly luggage: Luggage | undefined;
}

export class UndoStack {
  readonly #doc: LoroDoc;
  readonly #manager: UndoManager;
  #isOpen = false;
  /** For the next step that is put on a stack. */
  #luggage: Luggage | undefined;
  /** What the running undo or redo takes back. */
  #performed: Omit<Performed, 'isVisible'> | undefined;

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
        value: [this.#performed?.command ?? event?.origin ?? '', this.#luggage?.value ?? null],
        cursors: [...(this.#luggage?.cursors ?? [])],
      }),
      onPop: (_isUndo, { value: both, cursors }) => {
        const [command, value] = both as StepValue;
        const isEmpty = value === null && cursors.length === 0;
        this.#performed = { command, luggage: isEmpty ? undefined : { value, cursors } };
      },
    });
  }

  has(kind: 'undo' | 'redo'): boolean {
    return kind === 'undo' ? this.#manager.canUndo() : this.#manager.canRedo();
  }

  /** The step that comes next, and the value that went with it. */
  top(kind: 'undo' | 'redo'): { readonly command: string; readonly value: Value } | undefined {
    const both = kind === 'undo' ? this.#manager.topUndoValue() : this.#manager.topRedoValue();
    if (both === undefined) return undefined;
    const [command, value] = both as StepValue;
    return { command, value };
  }

  /** What is committed until `close` is one step. Cursors in the luggage are made just before. */
  open(luggage?: Luggage): void {
    this.close();
    this.#luggage = luggage;
    this.#manager.groupStart();
    this.#isOpen = true;
  }

  close(): void {
    if (this.#isOpen) this.#manager.groupEnd();
    this.#isOpen = false;
  }

  /** Takes back one step, or does it again; the luggage goes with the one that leads back. */
  perform(kind: 'undo' | 'redo', luggage?: Luggage): Performed | undefined {
    this.close();
    this.#luggage = luggage;
    const before = this.#doc.frontiers();
    try {
      this.#manager[kind]();
      // Set by `onPop` meanwhile. What undo returns does not tell whether there was a step.
      const performed = this.#performed;
      return performed && { ...performed, isVisible: isVisible(this.#doc, before) };
    } finally {
      this.#performed = undefined;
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
