// Opens a stored project: the snapshot that has the most in it, then whatever it lacks from the
// other ones and from the update files (docs/tech/storage-sync.md#reading-and-writing-them). Nothing
// is changed or deleted here. What cannot be read is left out and reported.
import type { Environment, Result } from '@scholion/core';
import {
  type Broken,
  brokenBy,
  type OpenFailure,
  type ProjectDocument,
  ProjectLoader,
  type TakeFailure,
  type Unreadable,
  type Versions,
  versionsIn,
} from '@scholion/core/document';
import { failure, success } from '@scholion/crypto';
import {
  type DataFileError,
  type DataFileName,
  type ProjectStorage,
  readDataFile,
} from './data-file.ts';
import { isDataFile, readUpdateName, type UpdateName } from './file-names.ts';
import { inFolder } from './paths.ts';
import type { Precaution } from './precaution.ts';
import type { StorageEntry, StorageError } from './storage.ts';

/** Something is wrong with a file or a folder. It stays as it is. */
export interface FileNotice {
  /** Inside `.scholion/`: of a file, of a device's folder, or of the folder with all of a kind. */
  readonly name: DataFileName | DataFolder;
  /** Whether the document has what is in it all the same. */
  readonly isTaken: boolean;
  readonly problem:
    | DataFileError
    | TakeFailure
    /** Somebody has given it another name than its content says, as sync tools do with conflicts. */
    | { readonly code: 'renamed' }
    /** Its record says something else than Loro's bytes behind it, or it is not of one session. */
    | { readonly code: 'other-record' }
    /** A snapshot whose state cannot be read, or is no project: its history was taken instead. */
    | { readonly code: 'other-state' }
    /** It builds on changes that are in none of the files, or only in one that was left out. */
    | { readonly code: 'waits' }
    /** The page has ended over it several times in a row, so it is not touched any more. */
    | { readonly code: 'left-out' };
}

export type LoadFailure =
  /** The folder cannot be listed, so nobody knows what is in it. */
  | StorageError
  /** There is no data file at all. */
  | { readonly code: 'nothing-stored' }
  /**
   * There is an encrypted file in what was taken for a plain project. What the author writes next
   * would be stored for everybody to read, so it does not open (docs/tech/encryption.md).
   */
  | { readonly code: 'encrypted' }
  /** There are some, and not one of them can be read. */
  | { readonly code: 'nothing-readable' }
  /** Loro fails whatever it is given: the page has to start again first. */
  | Broken
  /** The state of a snapshot, and its history as well. */
  | Unreadable
  | OpenFailure;

type DataFolder = 'sync' | 'snapshots';

export interface LoadOptions {
  readonly project: ProjectStorage;
  readonly environment: Pick<Environment, 'randomBytes'>;
  /**
   * Whether to believe no snapshot what it says about the state of the project: where others can
   * write into the folder, and when Loro has failed over the project while it was open. It takes
   * far longer (docs/tech/storage-sync.md#files-over-which-loro-fails).
   */
  readonly isFromHistory: boolean;
  readonly precaution: Precaution;
  /** Called between two files: gives way to the browser when it is time. */
  readonly breathe: () => Promise<void> | undefined;
}

export interface Loading {
  readonly result: Result<ProjectDocument, LoadFailure>;
  readonly notices: readonly FileNotice[];
}

/** More files than this that break Loro one after the other: then it is not the files. */
const MAX_BREAKING = 20;

export async function loadProject(options: LoadOptions): Promise<Loading> {
  const loading = await loadInRuns(options).catch((error: unknown): Loading => {
    // Not even an empty document can be made, or Loro fails where it only says what it has.
    const broken = brokenBy(error);
    if (broken === undefined) throw error;
    return { result: failure(broken), notices: [] };
  });
  const { result } = loading;
  if (result.ok) options.precaution.isOver();
  // If Loro itself is broken the page ends now, over the file that is noted.
  else if (result.error.code !== 'broken' || !result.error.isLoroBroken) options.precaution.rests();
  return loading;
}

async function loadInRuns(options: LoadOptions): Promise<Loading> {
  /** Those without which the others were tried again, each time in a new document. */
  const breaking = new Map<DataFileName, FileNotice>();
  let { isFromHistory } = options;
  /** The snapshot whose state was no good. */
  let doubted: DataFileName | undefined;
  let isSecondLook = false;
  for (;;) {
    const listed = await listFiles(options);
    if (!listed.ok) return { result: listed, notices: [...breaking.values()] };
    const run = new LoadingRun({ ...options, isFromHistory }, listed.value, breaking);
    const result = await run.load();
    const { culprit } = run;
    const isLoroBroken = culprit?.problem.code === 'broken' && culprit.problem.isLoroBroken;
    if (!isLoroBroken && !isFromHistory && run.failedState !== undefined) {
      isFromHistory = true;
      doubted = run.failedState;
    } else if (culprit === undefined && run.hasMissed && !isSecondLook) {
      // Another program has moved or replaced a file since the folder was listed.
      isSecondLook = true;
    } else if (culprit === undefined || isLoroBroken || breaking.size >= MAX_BREAKING) {
      if (culprit !== undefined) run.notices.set(culprit.name, culprit);
      const isKnown = (name: DataFileName): boolean => breaking.has(name) || run.notices.has(name);
      if (result.ok && doubted !== undefined && !isKnown(doubted)) {
        const problem = { code: 'other-state' } as const;
        run.notices.set(doubted, { name: doubted, isTaken: true, problem });
      }
      return { result, notices: [...breaking.values(), ...run.notices.values()] };
    } else breaking.set(culprit.name, culprit);
  }
}

interface Files {
  readonly snapshots: readonly DataFileName[];
  /** The update files of each session in the order in which they were written. */
  readonly sessions: readonly (readonly UpdateName[])[];
  /** Whatever somebody else has given a name. */
  readonly others: readonly DataFileName[];
  /** Folders that nobody can look into. */
  readonly closed: readonly FileNotice[];
}

/** Without it everything else may open. */
interface Culprit extends FileNotice {
  readonly name: DataFileName;
  readonly problem: Broken | Unreadable;
}

/** What is known of a file that was read. */
interface Content {
  readonly name: DataFileName;
  readonly versions: Versions;
  readonly payload: Uint8Array;
  /** Whether its name and its record say the same as what is in it. */
  readonly isSound: boolean;
}

class LoadingRun {
  readonly notices = new Map<FileNotice['name'], FileNotice>();
  /** Whether a file was no longer there when it was to be read. */
  hasMissed = false;
  culprit: Culprit | undefined;
  #isEncrypted = false;
  /** The snapshot that everything else was added to: its state is where the document began. */
  #base: DataFileName | undefined;
  #hasFailed = false;
  readonly #options: LoadOptions;
  readonly #files: Files;
  readonly #leftOut: ReadonlyMap<DataFileName, unknown>;
  readonly #loader: ProjectLoader;
  /** What was taken, to see in the end whether all of it has found its place. */
  readonly #taken = new Map<DataFileName, Versions>();

  constructor(options: LoadOptions, files: Files, leftOut: ReadonlyMap<DataFileName, unknown>) {
    this.#options = options;
    this.#files = files;
    this.#leftOut = leftOut;
    this.#loader = new ProjectLoader(options);
    for (const notice of files.closed) this.notices.set(notice.name, notice);
    this.hasMissed = files.closed.some(({ problem }) => problem.code === 'not-found');
  }

  async load(): Promise<Result<ProjectDocument, LoadFailure>> {
    await this.#loadSnapshots();
    for (const session of this.#files.sessions) await this.#loadSession(session);
    for (const name of this.#files.others) {
      const content = await this.#read(name);
      if (content !== undefined) await this.#take(content);
    }
    if (this.#isEncrypted) return failure({ code: 'encrypted' });
    if (this.culprit !== undefined) return failure(this.culprit.problem);
    if (this.#taken.size === 0) {
      return failure({ code: this.#isNothingThere ? 'nothing-stored' : 'nothing-readable' });
    }
    for (const [name, versions] of this.#taken) {
      if (!this.#loader.covers(versions)) this.#notice(name, { code: 'waits' });
    }
    if (this.#base !== undefined) this.#options.precaution.begins(this.#base);
    const opened = this.#loader.finish();
    if (!opened.ok && this.#base !== undefined) {
      this.#hasFailed = true;
      const { error: problem } = opened;
      if (problem.code === 'broken' || problem.code === 'unreadable') {
        this.culprit = { name: this.#base, isTaken: false, problem };
      }
    }
    return opened;
  }

  /** The snapshot with which the project did not open, if it may be its state. */
  get failedState(): DataFileName | undefined {
    return this.#hasFailed ? this.#base : undefined;
  }

  get #isNothingThere(): boolean {
    const { snapshots, sessions, others, closed } = this.#files;
    return [snapshots, sessions, others, closed].every(({ length }) => length === 0);
  }

  /**
   * First the one with the most operations in it, then every other one that has some that are
   * missing: update files that it covers may be gone.
   */
  async #loadSnapshots(): Promise<void> {
    let best: Content | undefined;
    const rest: Pick<Content, 'name' | 'versions'>[] = [];
    for (const name of this.#files.snapshots) {
      const content = await this.#read(name);
      if (content === undefined) continue;
      // Only one is kept in memory.
      if (best === undefined || sum(content.versions) > sum(best.versions)) {
        if (best !== undefined) rest.push({ name: best.name, versions: best.versions });
        best = content;
      } else rest.push({ name, versions: content.versions });
    }
    if (best !== undefined) {
      this.#base = best.name;
      await this.#take(best);
    }
    for (const { name, versions } of rest) {
      if (this.#loader.covers(versions)) continue;
      const content = await this.#read(name);
      if (content !== undefined) await this.#take(content);
    }
  }

  /**
   * Each file of a session goes on where the one before it ended. So they are read from the last one
   * back to the first that has nothing new, and a folder of a hundred thousand costs no more than
   * what is missing. Somebody else's file can end this too early only if it has changes of this very
   * session in it (docs/tech/storage-sync.md#reading-and-writing-them).
   */
  async #loadSession(files: readonly UpdateName[]): Promise<void> {
    const needed: Content[] = [];
    for (const { name } of files.toReversed()) {
      const content = await this.#read(name);
      if (content === undefined) continue;
      if (!this.#loader.covers(content.versions)) needed.push(content);
      else if (content.isSound) break;
    }
    for (const content of needed.reverse()) await this.#take(content);
  }

  /** Nothing if it cannot be read, or if nothing more is to be read at all. */
  async #read(name: DataFileName): Promise<Content | undefined> {
    if (this.#isOver || this.#leftOut.has(name)) return undefined;
    if (this.#options.precaution.isLeftOut(name)) {
      this.#notice(name, { code: 'left-out' });
      return undefined;
    }
    this.#options.precaution.begins(name);
    const file = await readDataFile(this.#options.project, name);
    if (!file.ok) {
      this.#refuse(name, file.error);
      return undefined;
    }
    const { kind, peer, counter, payload } = file.value;
    const beginning = versionsIn(payload);
    if (!beginning.ok) {
      this.#refuse(name, beginning.error);
      return undefined;
    }
    const versions = beginning.value;
    const given = kind === 'update' ? nameIn(name) : undefined;
    const isRenamed = kind === 'update' && (given?.peer !== peer || given.counter !== counter);
    const isOfOneSession = kind === 'snapshot' || (versions.size === 1 && versions.has(peer));
    const isSound = !isRenamed && isOfOneSession && areSame(versions, file.value.versions);
    if (!isSound) this.#notice(name, { code: isRenamed ? 'renamed' : 'other-record' }, true);
    return { name, versions, payload, isSound };
  }

  async #take({ name, versions, payload }: Content): Promise<void> {
    if (this.#isOver) return;
    this.#options.precaution.begins(name);
    const taken = this.#loader.take(payload);
    if (taken.ok) this.#taken.set(name, versions);
    else {
      this.#refuse(name, taken.error);
      if (name === this.#base) this.#hasFailed = true;
    }
    const pause = this.#options.breathe();
    if (pause === undefined) return;
    this.#options.precaution.rests();
    await pause;
  }

  #refuse(name: DataFileName, problem: DataFileError | TakeFailure): void {
    if (problem.code === 'broken') this.culprit = { name, isTaken: false, problem };
    else this.#notice(name, problem);
    if (problem.code === 'not-found') this.hasMissed = true;
    if (problem.code === 'encrypted') this.#isEncrypted = true;
  }

  get #isOver(): boolean {
    return this.#isEncrypted || this.culprit !== undefined;
  }

  /** What is wrong with a file is said once, and that it is left out comes after everything else. */
  #notice(name: DataFileName, problem: FileNotice['problem'], isTaken = false): void {
    this.notices.set(name, { name, isTaken, problem });
  }
}

async function listFiles({ project }: LoadOptions): Promise<Result<Files, StorageError>> {
  const closed: FileNotice[] = [];
  const list = async (
    name: FileNotice['name'],
    canDoWithout: (error: StorageError) => boolean,
  ): Promise<Result<readonly StorageEntry[], StorageError>> => {
    const listed = await project.fs.list(inFolder(project.folder, `.scholion/${name}`));
    if (listed.ok || !canDoWithout(listed.error)) return listed;
    closed.push({ name, isTaken: false, problem: listed.error });
    return success([]);
  };
  // A file in the place of the folder: then there is none of these.
  const isNoFolder = ({ code }: StorageError): boolean => code === 'wrong-kind';
  const snapshots = await list('snapshots', isNoFolder);
  if (!snapshots.ok) return snapshots;
  const devices = await list('sync', isNoFolder);
  if (!devices.ok) return devices;

  const sessions: (readonly UpdateName[])[] = [];
  const others = devices.value.filter(isData).map(({ name }): DataFileName => `sync/${name}`);
  const folders = devices.value.filter(({ kind }) => kind === 'folder').map(({ name }) => name);
  for (const device of folders) {
    // What one device has written is no reason to keep back the rest.
    const files = await list(`sync/${device}`, () => true);
    if (!files.ok) return files;
    const byPeer = new Map<string, UpdateName[]>();
    for (const { name } of files.value.filter(isData)) {
      const update = readUpdateName(device, name);
      if (update === undefined) others.push(`sync/${device}/${name}`);
      else {
        const session = byPeer.get(update.peer);
        if (session === undefined) byPeer.set(update.peer, [update]);
        else session.push(update);
      }
    }
    for (const session of byPeer.values()) {
      sessions.push(session.sort((a, b) => a.counter - b.counter));
    }
  }
  return success({
    snapshots: snapshots.value.filter(isData).map(({ name }): DataFileName => `snapshots/${name}`),
    sessions,
    others,
    closed,
  });
}

const isData = ({ kind, name }: StorageEntry): boolean => kind === 'file' && isDataFile(name);

function nameIn(name: DataFileName): UpdateName | undefined {
  const [, device = '', file = ''] = name.split('/');
  return readUpdateName(device, file);
}

const sum = (versions: Versions): number =>
  [...versions.values()].reduce((total, count) => total + count, 0);

const areSame = (one: Versions, other: Versions): boolean =>
  one.size === other.size && [...one].every(([peer, count]) => other.get(peer) === count);
