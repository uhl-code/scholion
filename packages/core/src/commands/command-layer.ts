// The one way into the document of an open project: everything that changes it goes through here, one
// command after the other (docs/tech/data-model.md#commands).
import type { ContainerID, LoroDoc } from 'loro-crdt';
import { type Identity, identityOf, keepIdentity } from '../document/meta.ts';
import { rescueStranded } from '../document/outline-changes.ts';
import { blockIds } from '../document/sketch-nodes.ts';
import { dropMarks, tidyTrash } from '../document/trash.ts';
import { outlineTree, sketchTree } from '../document/trees.ts';
import type { Environment } from '../environment.ts';
import { failure, type Result, success } from '../result.ts';
import { FORMAT_VERSION } from '../schema/meta.ts';
import type { Caller, Command, Source, Work } from './command.ts';
import { goesOn, stepAfter, type Typing, type TypingStep } from './typing.ts';
import { SYSTEM, type UndoResult, UndoStack } from './undo-stack.ts';

export type Call = {
  /** Given for what the author typed: it goes on with the typing step before, if it can. */
  readonly typing?: Typing;
} & (
  | {
      /** The user interface where nothing else is said. */
      readonly caller?: 'ui';
      readonly source?: Source;
    }
  /** Whoever else calls says where the change comes from: it is never recorded as the author's. */
  | { readonly caller: Exclude<Caller, 'ui'>; readonly source: Exclude<Source, 'ui'> }
);

/** What is wrong with a call, whatever the command. */
export type CallFailure =
  | { readonly code: 'not-allowed'; readonly command: string; readonly caller: Caller }
  | {
      readonly code: 'invalid-arguments';
      readonly command: string;
      /** Where in the arguments, and what, in English, for whoever wrote them. */
      readonly issues: readonly { readonly path: string; readonly message: string }[];
    };

export type ReceiveFailure =
  /** Bytes that are no changes of a Loro document. */
  | { readonly code: 'unreadable' }
  /**
   * Another device has brought the project into a format that this version does not know. Its
   * changes are in the document now, and nothing more may be written there.
   */
  | { readonly code: 'newer-format'; readonly formatVersion: number };

export class CommandLayer {
  readonly #work: Work;
  readonly #undo: UndoStack;
  readonly #identity: Identity;
  #typing: TypingStep | undefined;

  /** The layer is the only one that writes to the document from now on. */
  constructor(doc: LoroDoc, environment: Environment) {
    let taken: Set<string> | undefined;
    const takeBlockId = (id: string): boolean => {
      // Every block is looked at, once: the IDs that come from other devices later are not among
      // them, but two devices can take the same one anyway, and reading copes with that.
      taken ??= new Set(blockIds(doc).values());
      const isFree = !taken.has(id);
      taken.add(id);
      return isFree;
    };
    this.#work = { doc, environment, takeBlockId };
    this.#undo = new UndoStack(doc);
    this.#identity = identityOf(doc);
    this.#rescue();
    this.#commit(`${SYSTEM}outline.tidyTrash`, undefined, () => {
      tidyTrash(doc, environment.now());
      return success(null);
    });
  }

  /** Whether there are steps, though `undo` may still find that none of them has any effect left. */
  get canUndo(): boolean {
    return this.#undo.canUndo;
  }

  get canRedo(): boolean {
    return this.#undo.canRedo;
  }

  run<Args, Value, Failure, Prepared>(
    command: Command<Args, Value, Failure, Prepared>,
    args: NoInfer<Args>,
    { caller = 'ui', source = 'ui', typing }: Call = {},
  ): Result<Value, Failure | CallFailure> {
    const { name } = command;
    if (!command.callers.includes(caller)) {
      return failure({ code: 'not-allowed', command: name, caller });
    }
    const parsed = command.args.safeParse(args);
    if (!parsed.success) {
      const issues = parsed.error.issues.map(({ path, message }) => ({
        path: path.map(String).join('.'),
        message,
      }));
      return failure({ code: 'invalid-arguments', command: name, issues });
    }
    this.#expectNothingPending();

    let prepared: Prepared | undefined;
    const { prepare } = command;
    if (prepare !== undefined) {
      const before = this.#work.doc.opCount();
      const result = this.#commit(SYSTEM + name, undefined, () => prepare(this.#work, parsed.data));
      if (!result.ok) return result;
      prepared = result.value;
      // Loro would end the open step here anyway.
      if (this.#work.doc.opCount() > before) this.#endTyping();
    }

    const typed = typing && command.typed?.(parsed.data, prepared as Prepared);
    const time = this.#work.environment.now();
    const isMore =
      typed !== undefined &&
      this.#typing !== undefined &&
      goesOn(this.#typing, typed, typing ?? {}, time);
    if (!isMore) {
      this.#endTyping();
      this.#undo.open();
    }
    let isDone = false;
    try {
      // Only what does not come from the author's own hands says so in the history: a message on
      // every commit keeps Loro from storing the letters of a word as one change.
      const message = source === 'ui' ? undefined : `${source}:${name}`;
      const result = this.#commit(name, message, () =>
        command.run(this.#work, parsed.data, prepared as Prepared),
      );
      isDone = result.ok;
      return result;
    } finally {
      if (isDone && typed !== undefined) this.#typing = stepAfter(typed, typing ?? {}, time);
      else this.#endTyping();
    }
  }

  undo(): UndoResult {
    return this.#perform('undo');
  }

  redo(): UndoResult {
    return this.#perform('redo');
  }

  #perform(kind: 'undo' | 'redo'): UndoResult {
    const { doc } = this.#work;
    this.#expectNothingPending();
    this.#endTyping();
    const count = (): number => doc.version().get(doc.peerIdStr) ?? 0;
    const start = count();
    const result = this.#undo.perform(kind);
    this.#rescue(changedIn(doc, new Map([[doc.peerIdStr, { start, end: count() }]])));
    return result;
  }

  /** Takes in what other devices wrote. Whether anything was new, or still waits for the rest. */
  receive(update: Uint8Array): Result<{ readonly isComplete: boolean }, ReceiveFailure> {
    const { doc } = this.#work;
    this.#expectNothingPending();
    let status: ReturnType<LoroDoc['import']>;
    try {
      status = doc.import(update);
    } catch {
      return failure({ code: 'unreadable' });
    }
    const changed = changedIn(doc, status.success);
    if (this.#typing !== undefined && changed.has(this.#typing.text)) this.#endTyping();
    const { formatVersion } = identityOf(doc);
    if (formatVersion !== null && formatVersion > FORMAT_VERSION) {
      return failure({ code: 'newer-format', formatVersion });
    }
    this.#commit(`${SYSTEM}project.keepIdentity`, undefined, () => {
      keepIdentity(doc, this.#identity);
      return success(null);
    });
    this.#rescue(changed);
    return success({ isComplete: status.pending === null });
  }

  /** Forgets every step and lets go of Loro's memory; the document stays, but the layer is done. */
  free(): void {
    this.#endTyping();
    this.#undo.free();
  }

  #endTyping(): void {
    this.#typing = undefined;
    this.#undo.close();
  }

  /**
   * Sections do not stay in one whose creation was undone, here or elsewhere (M00-10e), and what
   * another device took out of the trash does not vanish when a step here deletes it anew. After an
   * import or a step, `changed` says what it was about.
   */
  #rescue(changed?: ReadonlySet<ContainerID>): void {
    const { doc, environment } = this.#work;
    const trees = [outlineTree(doc), sketchTree(doc)];
    const haveMoved = changed === undefined || trees.some(({ id }) => changed.has(id));
    this.#commit(`${SYSTEM}outline.rescue`, undefined, () => {
      rescueStranded(doc);
      dropMarks(doc, environment.now(), haveMoved);
      return success(null);
    });
  }

  #expectNothingPending(): void {
    if (this.#work.doc.getPendingTxnLength() > 0) {
      throw new Error('Something was written beside the command layer');
    }
  }

  /**
   * Writes, as one commit. Some reads commit what is there, with the origin set by then and only
   * once (M00-10d), so it is set ahead of the first write and again after every such commit. Half a
   * change never stays.
   */
  #commit<Value, Failure>(
    origin: string,
    message: string | undefined,
    write: () => Result<Value, Failure>,
  ): Result<Value, Failure> {
    const { doc } = this.#work;
    const before = doc.frontiers();
    const count = doc.opCount();
    const options = { origin, ...(message === undefined ? {} : { message }) };
    const stop = doc.subscribeLocalUpdates(() => {
      doc.setNextCommitOptions(options);
    });
    try {
      doc.setNextCommitOptions(options);
      const result = write();
      if (!result.ok && doc.opCount() > count) throw new Error(`${origin} failed halfway`);
      doc.commit(options);
      return result;
    } catch (error) {
      // Nothing is left over for the next commit, neither what was written nor the origin.
      if (doc.opCount() > count) this.#takeBack(before);
      else doc.commit(options);
      throw error;
    } finally {
      stop();
    }
  }

  /**
   * After a mistake in our code: the document says again what it said before. Letters that come back
   * are new ones to Loro, so the steps of before would take back the wrong ones: they are forgotten.
   */
  #takeBack(before: ReturnType<LoroDoc['frontiers']>): void {
    const { doc } = this.#work;
    const options = { origin: `${SYSTEM}takeBack` };
    doc.setNextCommitOptions(options);
    doc.commit(options);
    doc.setNextCommitOptions(options);
    doc.revertTo(before);
    doc.commit(options);
    this.#typing = undefined;
    this.#undo.clear();
  }
}

/** The containers that these changes are about. */
function changedIn(
  doc: LoroDoc,
  taken: ReturnType<LoroDoc['import']>['success'],
): ReadonlySet<ContainerID> {
  const changed = new Set<ContainerID>();
  for (const [peer, { start, end }] of taken) {
    for (const id of doc.getChangedContainersIn({ peer, counter: start }, end - start)) {
      changed.add(id);
    }
  }
  return changed;
}
