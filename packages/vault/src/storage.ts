// The one way to stored files (docs/tech/storage-sync.md#storage-adapters): every place that can hold
// a project — browser storage, a folder, the desktop's file system, memory — is an adapter with
// this interface. `describeStorage` in ./testing/contract.ts holds each of them to it.
import type { Bytes, Result } from '@scholion/crypto';

export type StorageError =
  /** No path of a vault, see `isVaultPath`. Nothing was looked up. */
  | { readonly code: 'invalid-path' }
  | { readonly code: 'not-found' }
  /** A folder is where a file is expected, or a file where a folder is. */
  | { readonly code: 'wrong-kind' }
  /** Something has this name already, and was not to be replaced. */
  | { readonly code: 'exists' }
  /** Larger than allowed; nothing was read or written. */
  | { readonly code: 'too-large'; readonly bytes: number }
  /** The disk is full, or the browser grants no more space. */
  | { readonly code: 'full' }
  /** The user has not allowed it, or not any more. */
  | { readonly code: 'denied' }
  /** The device or the place it is on failed: a removed disk, a read error. */
  | { readonly code: 'failed' };

export type StorageEntry =
  | {
      readonly kind: 'file';
      readonly name: string;
      readonly bytes: number;
      /** When it was written, in milliseconds since 1970, by the clock of whoever wrote it. */
      readonly modified: number;
    }
  | { readonly kind: 'folder'; readonly name: string };

/** Said with every write, so that nothing is replaced by accident. */
export type WriteMode = 'create' | 'replace';

/** Paths lead from the root of the storage, with "/" between their parts and none in front. */
export interface VaultFS {
  readonly kind: 'opfs' | 'fsa' | 'tauri' | 'memory';

  /** The whole file, unless it has more than `maxBytes`, which is known before any of it is read. */
  read(path: string, maxBytes: number): Promise<Result<Bytes, StorageError>>;

  /**
   * Puts a file in place as a whole, with the folders it needs: whoever reads the path sees what
   * was there before or all of `data`, also if the app ends in between (after a power cut, that is up
   * to the device). `create`
   * never touches a file that is there; of two at the same time only one succeeds. `data` stays the
   * caller's, who leaves it as it is until the answer.
   */
  write(path: string, data: Uint8Array, mode: WriteMode): Promise<Result<undefined, StorageError>>;

  /**
   * What is directly in a folder, in the order of the names; '' is the root. A folder that is not
   * there has nothing in it, but a root that cannot be reached is an error. A name that is no part
   * of a valid path, written by another program, is listed as well.
   */
  list(folder: string): Promise<Result<readonly StorageEntry[], StorageError>>;

  /** Deletes one file, never a folder. */
  remove(path: string): Promise<Result<undefined, StorageError>>;

  /** Moves one file, with the folders it needs, and never over something else. */
  rename(from: string, to: string): Promise<Result<undefined, StorageError>>;

  /**
   * Removes what interrupted writes left in a folder and below it, if it was written before `time`
   * (as in `modified`): a day ago while others may be writing, `Infinity` for all of it. Nothing
   * else shows these files. One that cannot be removed, as while it is being written, does not hold
   * up the others, but the call fails. Whoever wants all of it gone sees to it that nobody writes.
   */
  tidy(folder: string, time: number): Promise<Result<undefined, StorageError>>;

  /** Tells what other programs change in a folder and below it, until the result is called. */
  watch?(folder: string, onChange: (paths: readonly string[]) => void): () => void;

  /** Whether the browser has promised not to clear this storage when space runs short. */
  persistence(): Promise<'persistent' | 'best-effort' | 'unknown'>;
}
