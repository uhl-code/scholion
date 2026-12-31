// Storage in the browser's private file system (docs/tech/storage-sync.md#storage-adapters). Runs in
// the storage worker, because only a worker may write with synchronous access handles.
import { failure, type Result, success } from '@scholion/crypto';
import {
  folderOf,
  isTemporaryName,
  isVaultFolder,
  isVaultPath,
  nameOf,
  temporaryName,
} from './paths.ts';
import type { StorageEntry, StorageError, VaultFS } from './storage.ts';

/** What is used here of a file, and missing in the types of a page or not yet in the standard. */
interface StoredFile extends FileSystemFileHandle {
  createSyncAccessHandle(): Promise<{
    write(data: Uint8Array, options: { readonly at: number }): number;
    flush(): void;
    close(): void;
  }>;
  /** Replaces a file of this name in one step. WebKit wants the folder even if it is the same. */
  move(folder: FileSystemDirectoryHandle, name: string): Promise<void>;
}

/**
 * Held by whoever changes what has a name, and shared by readers, in every window: the browsers
 * have no way to move a file only if nothing is there. Moved onto a folder, a file replaces it
 * with all it holds in Firefox and ends up inside it in WebKit; and a file replaced while it is
 * read breaks the reading off or, in WebKit, gives a mixture of both.
 */
const LOCK = 'scholion-files';

const INVALID_PATH = failure({ code: 'invalid-path' } as const);

export interface OpfsOptions {
  /** The folder all paths start from: the root of the browser's storage, except in tests. */
  readonly root?: () => Promise<FileSystemDirectoryHandle>;
  /** How long a call waits for its turn, in milliseconds, before it fails. */
  readonly patience?: number;
  /** The Web Lock of everybody who uses this root: one for the whole app, except in tests. */
  readonly lock?: string;
}

export function createOpfsFS({
  root = () => navigator.storage.getDirectory(),
  // Far more than other windows need, unless one of them hangs.
  patience = 30_000,
  lock = LOCK,
}: OpfsOptions = {}): VaultFS {
  const turn = (mode: LockMode) => ({ mode, signal: AbortSignal.timeout(patience) });
  const changing = <T>(step: () => Promise<T>): Promise<T> =>
    navigator.locks.request(lock, turn('exclusive'), step);
  const looking = <T>(step: () => Promise<T>): Promise<T> =>
    navigator.locks.request(lock, turn('shared'), step);

  async function openFolder(folder: string, create = false): Promise<FileSystemDirectoryHandle> {
    let handle = await root().catch((error: unknown) => {
      // Any other name than this one, or a project would seem to be gone or empty.
      if (isMissing(error)) throw new DOMException();
      throw error;
    });
    if (folder === '') return handle;
    for (const name of folder.split('/')) {
      handle = await handle.getDirectoryHandle(name, { create });
    }
    return handle;
  }

  /** Whether nothing is left, as far as can be told. What cannot be removed holds nothing else up. */
  async function tidyFolder(folder: FileSystemDirectoryHandle, time: number): Promise<boolean> {
    let isAllGone = true;
    try {
      // All names first: a browser that lists in portions passes over some if others go meanwhile.
      for (const [name, handle] of await looking(() => contentOf(folder))) {
        if (isFolder(handle)) isAllGone = (await tidyFolder(handle, time)) && isAllGone;
        else if (isTemporaryName(name)) {
          isAllGone = (await removeLeftover(folder, handle, time)) && isAllGone;
        }
      }
      return isAllGone;
    } catch {
      return false;
    }
  }

  async function removeLeftover(
    folder: FileSystemDirectoryHandle,
    file: FileSystemFileHandle,
    time: number,
  ): Promise<boolean> {
    try {
      const { lastModified } = await file.getFile();
      if (lastModified < time) await changing(() => folder.removeEntry(file.name));
      return true;
    } catch (error) {
      // Put in place or tidied away by somebody else, or else unreadable or still being written.
      return isMissing(error);
    }
  }

  return {
    kind: 'opfs',

    async read(path, maxBytes) {
      if (!isVaultPath(path)) return INVALID_PATH;
      return attempt(() =>
        looking(async () => {
          const folder = await openFolder(folderOf(path));
          const file = await (await folder.getFileHandle(nameOf(path))).getFile();
          if (file.size > maxBytes) return failure({ code: 'too-large', bytes: file.size });
          return success(new Uint8Array(await file.arrayBuffer()));
        }),
      );
    },

    async write(path, data, mode) {
      if (!isVaultPath(path)) return INVALID_PATH;
      const name = nameOf(path);
      const obstacleIn = async (
        folder: FileSystemDirectoryHandle,
      ): Promise<StorageError | undefined> => {
        const kind = await kindOf(folder, name);
        if (kind === 'folder') return { code: 'wrong-kind' };
        return kind === 'file' && mode === 'create' ? { code: 'exists' } : undefined;
      };
      // Whatever goes missing on the way is the temporary file, which nobody asked for.
      return attempt(async () => {
        const temporary = temporaryName(randomId());
        const started = await changing(async () => {
          const folder = await openFolder(folderOf(path), true);
          const obstacle = await obstacleIn(folder);
          if (obstacle !== undefined) return failure(obstacle);
          const file = await folder.getFileHandle(temporary, { create: true });
          return success({ folder, file: file as StoredFile });
        });
        if (!started.ok) return started;
        const { folder, file } = started.value;
        let written: Result<undefined, StorageError> | undefined;
        try {
          if (!(await store(file, data))) return failure({ code: 'full' });
          written = await changing(async () => {
            // Again, because another write may have come first.
            const obstacle = await obstacleIn(folder);
            if (obstacle !== undefined) return failure(obstacle);
            await file.move(folder, name);
            return success(undefined);
          });
          return written;
        } finally {
          if (written?.ok !== true) {
            // If this fails as well, `tidy` finds the file later; the answer is why the write failed.
            await changing(() => folder.removeEntry(temporary)).catch(() => undefined);
          }
        }
      }, 'failed');
    },

    async list(folder) {
      if (!isVaultFolder(folder)) return INVALID_PATH;
      return attempt(
        () =>
          looking(async () => {
            const handle = await openFolder(folder).catch(unlessMissing);
            return success(handle === undefined ? [] : await entriesOf(handle));
          }),
        'failed',
      );
    },

    async remove(path) {
      if (!isVaultPath(path)) return INVALID_PATH;
      return attempt(() =>
        changing(async () => {
          const folder = await openFolder(folderOf(path));
          // Fails for a folder, which `removeEntry` would delete if it is empty.
          await folder.getFileHandle(nameOf(path));
          await folder.removeEntry(nameOf(path));
          return success(undefined);
        }),
      );
    },

    async rename(from, to) {
      if (!isVaultPath(from) || !isVaultPath(to)) return INVALID_PATH;
      return attempt(() =>
        changing(async () => {
          const source = await openFolder(folderOf(from));
          const file = (await source.getFileHandle(nameOf(from))) as StoredFile;
          if (from === to) return success(undefined);
          const target = await openFolder(folderOf(to), true);
          if ((await kindOf(target, nameOf(to))) !== undefined) return failure({ code: 'exists' });
          await file.move(target, nameOf(to));
          return success(undefined);
        }),
      );
    },

    async tidy(folder, time) {
      if (!isVaultFolder(folder)) return INVALID_PATH;
      return attempt(async () => {
        const start = await openFolder(folder).catch(unlessMissing);
        const isAllGone = start === undefined || (await tidyFolder(start, time));
        return isAllGone ? success(undefined) : failure({ code: 'failed' });
      }, 'failed');
    },

    async persistence() {
      try {
        return (await navigator.storage.persisted()) ? 'persistent' : 'best-effort';
      } catch {
        return 'unknown';
      }
    },
  };
}

/** Turns what the browser throws into a result; `missing` is what it means if something is. */
async function attempt<T>(
  work: () => Promise<Result<T, StorageError>>,
  missing: 'not-found' | 'failed' = 'not-found',
): Promise<Result<T, StorageError>> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    return failure({ code: isMissing(error) ? missing : codeOf(error) });
  }
}

function codeOf({ name }: DOMException): 'wrong-kind' | 'full' | 'denied' | 'failed' {
  switch (name) {
    case 'TypeMismatchError':
      return 'wrong-kind';
    case 'QuotaExceededError':
      return 'full';
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied';
    default:
      return 'failed';
  }
}

const isMissing = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'NotFoundError';

function unlessMissing(error: unknown): undefined {
  if (!isMissing(error)) throw error;
}

/** What has this name in a folder, if anything. */
async function kindOf(
  folder: FileSystemDirectoryHandle,
  name: string,
): Promise<StorageEntry['kind'] | undefined> {
  try {
    await folder.getFileHandle(name);
    return 'file';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TypeMismatchError') return 'folder';
    unlessMissing(error);
    return undefined;
  }
}

/** Whether all of it was stored; false if there was no room for the rest. */
async function store(file: StoredFile, data: Uint8Array): Promise<boolean> {
  const access = await file.createSyncAccessHandle();
  try {
    let at = 0;
    while (at < data.length) {
      const written = access.write(data.subarray(at), { at });
      // A browser may also write what fits instead of failing.
      if (written === 0) return false;
      at += written;
    }
    access.flush();
    return true;
  } finally {
    access.close();
  }
}

type Handle = FileSystemFileHandle | FileSystemDirectoryHandle;

async function contentOf(
  folder: FileSystemDirectoryHandle,
): Promise<readonly (readonly [string, Handle])[]> {
  const content: (readonly [string, Handle])[] = [];
  for await (const entry of folder.entries()) content.push(entry);
  return content;
}

async function entriesOf(folder: FileSystemDirectoryHandle): Promise<StorageEntry[]> {
  const entries: Promise<StorageEntry>[] = [];
  for (const [name, handle] of await contentOf(folder)) {
    if (isFolder(handle)) entries.push(Promise.resolve({ kind: 'folder', name }));
    else if (!isTemporaryName(name)) entries.push(entryOf(name, handle));
  }
  return (await Promise.all(entries)).sort((one, other) => (one.name < other.name ? -1 : 1));
}

async function entryOf(name: string, handle: FileSystemFileHandle): Promise<StorageEntry> {
  const { size, lastModified } = await handle.getFile();
  return { kind: 'file', name, bytes: size, modified: lastModified };
}

const isFolder = (handle: Handle): handle is FileSystemDirectoryHandle =>
  handle.kind === 'directory';

/** Random, because windows write side by side and none knows of the others' files. */
function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
