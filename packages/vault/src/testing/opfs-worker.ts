// The storage worker for tests: with a folder and a lock of its own, so that no window of the app has
// to wait for it, and with a device that fails or an app that ends where a test wants it.
import { createOpfsFS } from '../opfs.ts';
import { serveStorage, type StorageWorkerScope } from '../serve-storage.ts';

export interface OpfsTestOptions {
  readonly folder: string;
  readonly lock: string;
  readonly patience?: number;
  readonly fault?:
    /** Says `stopped` once so many bytes of a write are stored, and does nothing any more. */
    | { readonly kind: 'stop'; readonly arrived: number }
    /** Says `stopped` when all is stored but not in place yet, and never puts it there. */
    | { readonly kind: 'stop-before-move' }
    /** Stores half of what it is given and then throws as a full device does, or says nothing. */
    | { readonly kind: 'full' | 'full-in-silence' }
    /** Stores at most 1,000 bytes at a time. */
    | { readonly kind: 'slow' }
    | { readonly kind: 'no-move' }
    /** A bug: something else fails in the worker before a file is put in place. */
    | { readonly kind: 'bug-before-move' }
    /** The browser does not even have the step. */
    | { readonly kind: 'exception-in-move' }
    | { readonly kind: 'unreadable'; readonly name: string }
    /** Has opened a file to read it, says `reading`, and goes on once told to, on the channel. */
    | { readonly kind: 'hold-read' }
    /** The browser does not give its storage away, or has lost it. */
    | { readonly kind: 'no-root'; readonly error: 'SecurityError' | 'NotFoundError' };
}

/** Of the page's `Worker`, `name` carries the options. */
const scope = globalThis as unknown as StorageWorkerScope & {
  readonly name: string;
  postMessage(message: 'stopped'): void;
  readonly FileSystemSyncAccessHandle: { readonly prototype: Access };
  readonly FileSystemFileHandle: { readonly prototype: StoredFile };
  readonly LockManager: { readonly prototype: { request: () => Promise<unknown> } };
};
interface StoredFile {
  readonly name: string;
  move: () => Promise<void>;
  getFile: (this: StoredFile) => Promise<File>;
}
interface Access {
  write: (this: Access, data: Uint8Array, options: { readonly at: number }) => number;
  flush: (this: Access) => void;
  close: (this: Access) => void;
}

const { folder, lock, patience, fault } = JSON.parse(scope.name) as OpfsTestOptions;
const access = scope.FileSystemSyncAccessHandle.prototype;
const file = scope.FileSystemFileHandle.prototype;
const { write, flush } = access;
const never = (): Promise<never> => new Promise(() => undefined);

switch (fault?.kind) {
  case 'stop':
    access.write = function (data, options) {
      write.call(this, data.subarray(0, fault.arrived), options);
      flush.call(this);
      scope.postMessage('stopped');
      // From here on nothing happens: the file stays open, and nobody removes it.
      access.close = () => undefined;
      scope.LockManager.prototype.request = never;
      return 0;
    };
    break;
  case 'stop-before-move':
    file.move = () => {
      scope.postMessage('stopped');
      return never();
    };
    break;
  case 'full':
  case 'full-in-silence':
    access.write = function (data, options) {
      if (options.at > 0) {
        if (fault.kind === 'full') throw new DOMException('full', 'QuotaExceededError');
        return 0;
      }
      return write.call(this, data.subarray(0, data.length / 2), options);
    };
    break;
  case 'slow':
    access.write = function (data, options) {
      return write.call(this, data.subarray(0, 1_000), options);
    };
    break;
  case 'no-move':
    file.move = () => Promise.reject(new DOMException('unknown', 'UnknownError'));
    break;
  case 'bug-before-move':
    file.move = () => {
      setTimeout(() => {
        throw new Error('a bug in the worker');
      });
      return never();
    };
    break;
  case 'exception-in-move':
    file.move = () => Promise.reject(new TypeError('move is not a function'));
    break;
  case 'unreadable': {
    const { getFile } = file;
    file.getFile = function () {
      return this.name === fault.name
        ? Promise.reject(new DOMException('unknown', 'UnknownError'))
        : getFile.call(this);
    };
    break;
  }
  case 'hold-read': {
    const channel = new BroadcastChannel(folder);
    const stored: { arrayBuffer: (this: Blob) => Promise<ArrayBuffer> } = File.prototype;
    const { arrayBuffer } = stored;
    stored.arrayBuffer = async function () {
      const told = new Promise((resolve) => {
        channel.addEventListener('message', resolve, { once: true });
      });
      channel.postMessage('reading');
      await told;
      return arrayBuffer.call(this);
    };
    break;
  }
  case 'no-root':
  case undefined:
    break;
}

serveStorage(
  scope,
  createOpfsFS({
    lock,
    ...(patience !== undefined && { patience }),
    root: async () => {
      if (fault?.kind === 'no-root') throw new DOMException('no storage', fault.error);
      return (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true });
    },
  }),
);
