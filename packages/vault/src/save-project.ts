// Stores what the author writes, a moment after it was written, one file after the other
// (docs/tech/storage-sync.md#reading-and-writing-them).
import { type Batch, type CommandLayer, type Schedule, Unstored } from '@scholion/core/commands';
import type { ProjectDocument } from '@scholion/core/document';
import { type ProjectStorage, writeDataFile } from './data-file.ts';
import { updateName } from './file-names.ts';
import type { StorageError } from './storage.ts';

/** So long after the last change the author has paused, and it is stored. */
export const REST_MS = 300;
/** Whoever writes without a pause has it stored all the same: nothing waits longer than this. */
export const LIMIT_MS = 1_000;
/** What could not be stored is tried again, also when nothing more is written. */
export const RETRY_MS = 5_000;

export type SaveState =
  /** Everything is stored. */
  | { readonly kind: 'saved' }
  /** Something is on its way. */
  | { readonly kind: 'unsaved' }
  /** The last try failed; what is not stored is still in the document. */
  | { readonly kind: 'failed'; readonly error: StorageError };

export interface SaveOptions {
  readonly project: ProjectStorage;
  /** Of this device: it writes into no other folder. */
  readonly deviceId: string;
  readonly doc: ProjectDocument;
  readonly layer: Pick<CommandLayer, 'ended' | 'failed'>;
  readonly schedule: Schedule;
  /** Hears of every new state. */
  readonly onState: (state: SaveState) => void;
  /** Hears of mistakes in our code; what was to be stored is tried again. */
  readonly report: (error: unknown) => void;
}

/** The only one that stores the changes of this session, until it is freed. */
export class ProjectWriter {
  readonly #options: SaveOptions;
  readonly #unstored: Unstored;
  /** Of the next file of this session. */
  #counter = 1;
  #state: SaveState = { kind: 'saved' };
  #writing: Promise<boolean> | undefined;
  /** Until the author has paused, until nothing waits any longer, until the next try. */
  #rest: (() => void) | undefined;
  #limit: (() => void) | undefined;
  #retry: (() => void) | undefined;
  #isFree = false;

  constructor(options: SaveOptions) {
    this.#options = options;
    this.#unstored = new Unstored(options.doc, options.layer, () => {
      this.#later();
    });
    if (!this.#unstored.isEmpty) this.#later();
  }

  get state(): SaveState {
    return this.#state;
  }

  /**
   * Stores everything without waiting any longer, also what is written in the meantime. Whether
   * nothing is left; otherwise it is tried again later, as always. Once freed, it cannot say so.
   */
  async store(): Promise<boolean> {
    // A file that is being written does not have the last words in it yet.
    while (!this.#isFree && !this.#unstored.isEmpty) {
      if (!(await this.#write())) return false;
    }
    return !this.#isFree;
  }

  /**
   * Stores nothing any more: whoever wants the last words stored calls `store` first. Comes to its
   * end when the file that was just being written is there or has failed.
   */
  async free(): Promise<void> {
    this.#isFree = true;
    this.#stopWaiting();
    this.#unstored.free();
    await this.#writing;
  }

  #later(): void {
    const { schedule } = this.#options;
    this.#rest?.();
    this.#rest = schedule(() => void this.store(), REST_MS);
    this.#limit ??= schedule(() => {
      // While a file is being written this stores nothing new, and what comes then waits anew.
      this.#limit = undefined;
      void this.store();
    }, LIMIT_MS);
    if (this.#state.kind === 'saved') this.#say({ kind: 'unsaved' });
  }

  #stopWaiting(): void {
    for (const stop of [this.#rest, this.#limit, this.#retry]) stop?.();
    this.#rest = this.#limit = this.#retry = undefined;
  }

  /** Writes what there is now, unless something is being written. Whether that is stored. */
  #write(): Promise<boolean> {
    return (this.#writing ??= this.#writeBatches().finally(() => {
      this.#writing = undefined;
    }));
  }

  async #writeBatches(): Promise<boolean> {
    this.#stopWaiting();
    let error: StorageError | undefined;
    try {
      error = await this.#writeAll(this.#unstored.batches());
      // After many failures more can have come together than one file may hold.
      if (error?.code === 'too-large') error = await this.#writeAll(this.#unstored.commits);
    } catch (mistake) {
      this.#options.report(mistake);
      error = { code: 'failed' };
    }
    if (error !== undefined) {
      if (!this.#isFree) {
        this.#retry ??= this.#options.schedule(() => void this.store(), RETRY_MS);
      }
      this.#say({ kind: 'failed', error });
    } else this.#say({ kind: this.#unstored.isEmpty ? 'saved' : 'unsaved' });
    return error === undefined;
  }

  async #writeAll(batches: readonly Batch[]): Promise<StorageError | undefined> {
    for (const batch of batches) {
      const error = await this.#writeBatch(batch);
      if (error !== undefined) return error;
      this.#unstored.isStored(batch);
      if (this.#isFree) break;
    }
    return undefined;
  }

  async #writeBatch({ peer, end, payload }: Batch): Promise<StorageError | undefined> {
    const { project, deviceId } = this.#options;
    for (;;) {
      const counter = this.#counter;
      const name = updateName(deviceId, { peer, counter });
      const versions = new Map([[peer, end]]);
      const bytes = new Uint8Array(payload);
      const file = { kind: 'update', peer, counter, versions, payload: bytes } as const;
      const written = await writeDataFile(project, name, file);
      if (written.ok || written.error.code === 'exists') this.#counter += 1;
      if (written.ok) return undefined;
      // An earlier try got there, though it seemed to fail. What it has in it is less than this, or
      // the same: taken in twice, it does no harm.
      if (written.error.code !== 'exists') return written.error;
    }
  }

  #say(state: SaveState): void {
    if (this.#isFree || (state.kind === this.#state.kind && state.kind !== 'failed')) return;
    this.#state = state;
    this.#options.onState(state);
  }
}
