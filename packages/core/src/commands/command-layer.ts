// The one way into the document of an open project: everything that changes it goes through here, one
// command after the other (docs/tech/data-model.md#commands).
import type { ContainerID, LoroDoc } from 'loro-crdt';
import { type Identity, identityOf, keepIdentity } from '../document/meta.ts';
import { rescueStranded } from '../document/outline-changes.ts';
import { type Unreadable, versionsIn } from '../document/project.ts';
import { blockIds } from '../document/sketch-nodes.ts';
import { dropMarks, tidyTrash } from '../document/trash.ts';
import { outlineTree, sketchTree } from '../document/trees.ts';
import type { Environment } from '../environment.ts';
import { failure, type Result, success } from '../result.ts';
import { FORMAT_VERSION } from '../schema/meta.ts';
import type { Caller, Command, Source, Work } from './command.ts';
import { goesOn, stepAfter, type Typing, type TypingStep } from './typing.ts';
import type { Companion } from './companion.ts';
import { brokenBy, type Ended } from '../document/ended.ts';
import { type Performed, SYSTEM, UndoStack } from './undo-stack.ts';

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

export type UndoResult =
  | { readonly kind: 'undone' | 'redone'; readonly command: string }
  | { readonly kind: 'nothing' }
  | { readonly kind: 'refused'; readonly error: Ended };

export class CommandLayer {
  readonly #work: Work;
  readonly #undo: UndoStack;
  readonly #identity: Identity;
  readonly #companion: Companion | undefined;
  #typing: TypingStep | undefined;
  #ended: Ended | undefined;

  /** The layer is the only one that writes to the document from now on. */
  constructor(doc: LoroDoc, environment: Environment, companion?: Companion) {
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
    this.#companion = companion;
    this.#unlessEnded(() => {
      if (this.#isNewer()) return success(null);
      this.#rescue();
      return this.#commit(`${SYSTEM}outline.tidyTrash`, undefined, () => {
        tidyTrash(doc, environment.now());
        return success(null);
      });
    });
  }

  /**
   * Set once nothing is written here any more: every call is refused with it. The document, if it
   * is broken, is not touched again either, not even to free it, which would fail as well.
   */
  get ended(): Ended | undefined {
    return this.#ended;
  }

  /** Whether there are steps, though `undo` may still find that none of them has any effect left. */
  get canUndo(): boolean {
    return this.#has('undo');
  }

  get canRedo(): boolean {
    return this.#has('redo');
  }

  #has(kind: 'undo' | 'redo'): boolean {
    const result = this.#unlessEnded(() => success(this.#undo.has(kind)));
    return result.ok && result.value;
  }

  /**
   * For whoever reads the document outside a command and meets an error there: says whether that was
   * a trap in Loro, and then ends the project like one met in here.
   */
  failed(error: unknown): Ended | undefined {
    const broken = brokenBy(error);
    // What is met later is only what the first one left behind.
    if (broken !== undefined && !this.#isBroken) this.#ended = broken;
    return broken && this.#ended;
  }

  run<Args, Value, Failure, Prepared>(
    command: Command<Args, Value, Failure, Prepared>,
    args: NoInfer<Args>,
    call: Call = {},
  ): Result<Value, Failure | CallFailure | Ended> {
    return this.#unlessEnded(() => this.#run(command, args, call));
  }

  #run<Args, Value, Failure, Prepared>(
    command: Command<Args, Value, Failure, Prepared>,
    args: Args,
    { caller = 'ui', source = 'ui', typing }: Call,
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
      this.#undo.open(this.#companion?.pack({ kind: 'command', command: name, args: parsed.data }));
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
    const count = (): number => doc.version().get(doc.peerIdStr) ?? 0;
    const result = this.#unlessEnded((): Result<Performed | undefined, never> => {
      this.#expectNothingPending();
      this.#endTyping();
      const start = count();
      let step: Performed | undefined;
      do {
        const top = this.#undo.top(kind);
        step = this.#undo.perform(kind, top && this.#companion?.pack({ kind, ...top }));
        const { luggage } = step ?? {};
        if (luggage === undefined) continue;
        this.#commit(`${SYSTEM}undo.unpack`, undefined, () =>
          success(this.#companion?.unpack(luggage)),
        );
      } while (step?.isVisible === false);
      this.#rescue(changedIn(doc, new Map([[doc.peerIdStr, { start, end: count() }]])));
      return success(step);
    });
    if (!result.ok) return { kind: 'refused', error: result.error };
    if (result.value === undefined) return { kind: 'nothing' };
    return { kind: kind === 'undo' ? 'undone' : 'redone', command: result.value.command };
  }

  /**
   * Takes in what other devices wrote. Whether anything was new, or still waits for the rest. If
   * this ends the project as `broken`, these bytes may be to blame: opening it again from storage
   * leaves out a file that breaks the new document as well.
   */
  receive(update: Uint8Array): Result<{ readonly isComplete: boolean }, Unreadable | Ended> {
    return this.#unlessEnded(() => this.#receive(update));
  }

  #receive(update: Uint8Array): Result<{ readonly isComplete: boolean }, Unreadable | Ended> {
    const { doc } = this.#work;
    this.#expectNothingPending();
    const versions = versionsIn(update);
    if (!versions.ok) {
      if (versions.error.code === 'broken') this.#ended = versions.error;
      return versions;
    }
    const mine = doc.oplogVersion().get(doc.peerIdStr) ?? 0;
    if ((versions.value.get(doc.peerIdStr) ?? 0) > mine) {
      this.#ended = { code: 'taken-peer' };
      return failure(this.#ended);
    }
    let status: ReturnType<LoroDoc['import']>;
    try {
      status = doc.import(update);
    } catch (error) {
      if (brokenBy(error) !== undefined) throw error;
      return failure({ code: 'unreadable' });
    }
    const changed = changedIn(doc, status.success);
    if (this.#typing !== undefined && changed.has(this.#typing.text)) this.#endTyping();
    const newer = this.#isNewer();
    if (newer !== undefined) return failure(newer);
    this.#commit(`${SYSTEM}project.keepIdentity`, undefined, () => {
      keepIdentity(doc, this.#identity);
      return success(null);
    });
    this.#rescue(changed);
    return success({ isComplete: status.pending === null });
  }

  /** Forgets every step and lets go of Loro's memory; the document stays, but the layer is done. */
  free(): void {
    if (this.#isBroken) return;
    try {
      this.#endTyping();
      this.#undo.free();
    } catch (error) {
      if (this.failed(error) === undefined) throw error;
    }
  }

  get #isBroken(): boolean {
    return this.#ended?.code === 'broken';
  }

  #endTyping(): void {
    this.#typing = undefined;
    if (!this.#isBroken) this.#undo.close();
  }

  /** Every call from outside goes through here. */
  #unlessEnded<Value, Failure>(work: () => Result<Value, Failure>): Result<Value, Failure | Ended> {
    if (this.#ended !== undefined) return failure(this.#ended);
    try {
      return work();
    } catch (error) {
      const ended = this.failed(error);
      if (ended === undefined) throw error;
      return failure(ended);
    }
  }

  /** Notes a trap at once, before anything that runs on the way out touches the document again. */
  #watched<Value>(work: () => Value): Value {
    try {
      return work();
    } catch (error) {
      this.failed(error);
      throw error;
    }
  }

  /** Ends the project for this version if its format is one of a later version. */
  #isNewer(): Ended | undefined {
    const { formatVersion } = identityOf(this.#work.doc);
    if (formatVersion !== null && formatVersion > FORMAT_VERSION) {
      this.#ended = { code: 'newer-format', formatVersion };
    }
    return this.#ended;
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
    return this.#watched(() => this.#write(origin, message, write));
  }

  #write<Value, Failure>(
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
      if (this.failed(error) !== undefined) throw error;
      // Nothing is left over for the next commit, neither what was written nor the origin.
      this.#watched(() => {
        if (doc.opCount() > count) this.#takeBack(before);
        else doc.commit(options);
      });
      throw error;
    } finally {
      if (!this.#isBroken) stop();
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
