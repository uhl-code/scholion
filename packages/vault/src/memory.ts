// Storage that ends with the page: for tests, and where the browser offers none
// (docs/tech/storage-sync.md#storage-adapters). It writes in the same steps as the lasting ones, so
// that tests can break it off between them.
import { type Bytes, failure, success } from '@scholion/crypto';
import {
  folderOf,
  inFolder,
  isTemporaryName,
  isVaultFolder,
  isVaultPath,
  temporaryName,
} from './paths.ts';
import type { StorageEntry, StorageError, VaultFS, WriteMode } from './storage.ts';

export interface MemoryFile {
  readonly bytes: Bytes;
  readonly modified: number;
}

/** What the device does before it answers. A write has two steps: `write`, then `rename`. */
export interface DeviceStep {
  readonly step: 'read' | 'write' | 'list' | 'remove' | 'rename';
  /** The path the adapter was called with, for `rename` in a write the one it writes. */
  readonly path: string;
}

export interface DeviceFault {
  readonly error: StorageError;
  /** How many bytes of a write arrive nonetheless; none if left out. */
  readonly written?: number;
  /** The app ends here: nobody tidies up, and this adapter does nothing any more. */
  readonly stops?: boolean;
}

export interface MemoryFSOptions {
  /** What is stored, by path. A second adapter on the same map sees it as after a restart. */
  readonly files?: Map<string, MemoryFile>;
  readonly now?: () => number;
  /** Asked before every step; a promise holds the step up, a fault breaks it off. */
  readonly device?: (
    step: DeviceStep,
  ) => DeviceFault | undefined | Promise<DeviceFault | undefined>;
}

export function createMemoryFS({
  files = new Map<string, MemoryFile>(),
  now = Date.now,
  device,
}: MemoryFSOptions = {}): VaultFS {
  let stopped = false;
  /** Asked again after every wait. */
  const isStopped = (): boolean => stopped;

  async function reach(step: DeviceStep['step'], path: string): Promise<DeviceFault | undefined> {
    const fault = stopped ? undefined : await device?.({ step, path });
    if (fault?.stops === true) stopped = true;
    return fault ?? (stopped ? { error: { code: 'failed' } } : undefined);
  }

  const isFolder = (path: string): boolean => {
    for (const file of files.keys()) if (file.startsWith(`${path}/`)) return true;
    return false;
  };

  /** Whether one of the folders a path leads through is a file. */
  const isBelowFile = (path: string): boolean => {
    for (let folder = folderOf(path); folder !== ''; folder = folderOf(folder)) {
      if (files.has(folder)) return true;
    }
    return false;
  };

  const missing = (path: string): StorageError => ({
    code: isFolder(path) ? 'wrong-kind' : 'not-found',
  });

  const inTheWay = (path: string, mode: WriteMode): StorageError | undefined => {
    if (isFolder(path) || isBelowFile(path)) return { code: 'wrong-kind' };
    return mode === 'create' && files.has(path) ? { code: 'exists' } : undefined;
  };

  function unusedTemporary(folder: string): string {
    let id = 0;
    while (files.has(inFolder(folder, temporaryName(String(id))))) id += 1;
    return inFolder(folder, temporaryName(String(id)));
  }

  return {
    kind: 'memory',

    async read(path, maxBytes) {
      if (!isVaultPath(path)) return failure({ code: 'invalid-path' });
      const fault = await reach('read', path);
      if (fault !== undefined) return failure(fault.error);
      const file = files.get(path);
      if (file === undefined) return failure(missing(path));
      const { length } = file.bytes;
      if (length > maxBytes) return failure({ code: 'too-large', bytes: length });
      return success(file.bytes.slice());
    },

    async write(path, data, mode) {
      if (!isVaultPath(path)) return failure({ code: 'invalid-path' });
      if (isStopped()) return failure({ code: 'failed' });
      const obstacle = inTheWay(path, mode);
      if (obstacle !== undefined) return failure(obstacle);
      const temporary = unusedTemporary(folderOf(path));
      // There at once, so that another write takes another name.
      let part: MemoryFile = { bytes: new Uint8Array(0), modified: now() };
      files.set(temporary, part);
      /** Whether nobody has tidied it away in the meantime. */
      const isThere = (): boolean => files.get(temporary) === part;

      const writing = await reach('write', path);
      if (isThere()) {
        const arrived = writing === undefined ? data.length : (writing.written ?? 0);
        part = { bytes: new Uint8Array(data.subarray(0, arrived)), modified: now() };
        files.set(temporary, part);
      }
      const fault = writing ?? (await reach('rename', path));
      if (isStopped() || !isThere()) return failure(fault?.error ?? { code: 'failed' });
      files.delete(temporary);
      if (fault !== undefined) return failure(fault.error);
      // Again, because another write may have come first.
      const newObstacle = inTheWay(path, mode);
      if (newObstacle !== undefined) return failure(newObstacle);
      files.set(path, part);
      return success(undefined);
    },

    async list(folder) {
      if (!isVaultFolder(folder)) return failure({ code: 'invalid-path' });
      const fault = await reach('list', folder);
      if (fault !== undefined) return failure(fault.error);
      if (files.has(folder) || isBelowFile(folder)) return failure({ code: 'wrong-kind' });
      return success(entriesOf(files, folder));
    },

    async remove(path) {
      if (!isVaultPath(path)) return failure({ code: 'invalid-path' });
      const fault = await reach('remove', path);
      if (fault !== undefined) return failure(fault.error);
      return files.delete(path) ? success(undefined) : failure(missing(path));
    },

    async rename(from, to) {
      if (!isVaultPath(from) || !isVaultPath(to)) return failure({ code: 'invalid-path' });
      const fault = await reach('rename', from);
      if (fault !== undefined) return failure(fault.error);
      const file = files.get(from);
      if (file === undefined) return failure(missing(from));
      if (from === to) return success(undefined);
      if (files.has(to) || isFolder(to)) return failure({ code: 'exists' });
      if (isBelowFile(to)) return failure({ code: 'wrong-kind' });
      files.delete(from);
      files.set(to, file);
      return success(undefined);
    },

    async tidy(folder, time) {
      if (!isVaultFolder(folder)) return failure({ code: 'invalid-path' });
      const fault = await reach('remove', folder);
      if (fault !== undefined) return failure(fault.error);
      for (const [path, { modified }] of files) {
        const isBelow = folder === '' || path.startsWith(`${folder}/`);
        if (isBelow && isTemporaryName(nameOf(path)) && modified < time) files.delete(path);
      }
      return success(undefined);
    },

    // It is gone with the page, which no promise of the browser changes; `kind` says so.
    persistence: () => Promise.resolve('best-effort'),
  };
}

function nameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

function entriesOf(
  files: ReadonlyMap<string, MemoryFile>,
  folder: string,
): readonly StorageEntry[] {
  const start = folder === '' ? '' : `${folder}/`;
  const entries = new Map<string, StorageEntry>();
  for (const [path, { bytes, modified }] of files) {
    if (!path.startsWith(start)) continue;
    const [name = '', ...below] = path.slice(start.length).split('/');
    if (below.length > 0) entries.set(name, { kind: 'folder', name });
    else if (!isTemporaryName(name)) {
      entries.set(name, { kind: 'file', name, bytes: bytes.length, modified });
    }
  }
  return [...entries.values()].sort((one, other) => (one.name < other.name ? -1 : 1));
}
