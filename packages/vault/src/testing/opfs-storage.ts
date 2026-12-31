// The browser's private file system for the checks: a folder of its own for each storage, and
// workers that fail or end where a check wants it.
import { connectStorage, type StorageConnection } from '../connect-storage.ts';
import { bytesOf, DONE, refusal, type StorageCheck, type StorageUnderTest } from './contract.ts';
import type { OpfsTestOptions } from './opfs-worker.ts';

export interface OpfsUnderTest extends StorageUnderTest {
  readonly folder: string;
  /** Held by its workers when they change something. */
  readonly lock: string;
  open(fault?: OpfsTestOptions['fault']): Promise<StorageConnection>;
  /** A worker on this storage, which ends with it. */
  startWorker(options?: Omit<OpfsTestOptions, 'folder' | 'lock'>): Worker;
  dispose(): Promise<void>;
}

/** Starts `opfs-worker.ts` with this name, which carries its options. */
export type StartOpfsWorker = (name: string) => Worker;

const NO_LIMIT = Number.MAX_SAFE_INTEGER;
/** A browser gives the files of a worker free some time after it has ended. */
const PATIENCE = 10_000;

/** Tries until it works, and fails with the last reason. */
export async function retry<Value>(attempt: () => Promise<Value>): Promise<Value> {
  const end = performance.now() + PATIENCE;
  for (;;) {
    try {
      return await attempt();
    } catch (error) {
      if (performance.now() > end) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const getRoot = (): Promise<FileSystemDirectoryHandle> => navigator.storage.getDirectory();

/** The folder of a storage in the private file system. */
export const openFolder = async (folder: string): Promise<FileSystemDirectoryHandle> =>
  (await getRoot()).getDirectoryHandle(folder, { create: true });

async function filesIn(folder: FileSystemDirectoryHandle, path = ''): Promise<string[]> {
  const files: string[] = [];
  for await (const [name, handle] of folder.entries()) {
    if (handle.kind === 'file') files.push(path + name);
    else files.push(...(await filesIn(handle, `${path}${name}/`)));
  }
  return files;
}

/** Waits until nobody has a file open for writing. */
async function released(folder: FileSystemDirectoryHandle, path: string): Promise<void> {
  const parts = path.split('/');
  const name = parts.pop() ?? '';
  let parent = folder;
  for (const part of parts) parent = await parent.getDirectoryHandle(part);
  const file = await parent.getFileHandle(name);
  await retry(async () => {
    const writable = await file.createWritable({ keepExistingData: true });
    await writable.abort();
  });
}

const nextMessage = (from: Worker | BroadcastChannel): Promise<unknown> =>
  new Promise((resolve) => {
    const listener: EventListener = (event) => {
      resolve((event as MessageEvent<unknown>).data);
    };
    from.addEventListener('message', listener, { once: true });
  });

/** Removes a folder with all that is in it. */
export async function removeFolder(folder: string): Promise<void> {
  await openFolder(folder);
  const root = await getRoot();
  await retry(() => root.removeEntry(folder, { recursive: true }));
}

export function createOpfsStorage(folder: string, start: StartOpfsWorker): OpfsUnderTest {
  const lock = `scholion-files-${folder}`;
  const workers = new Set<Worker>();
  let isRemoved = false;
  /** A check that has run out of time goes on, and must not bring the folder back. */
  const assertThere = (): void => {
    if (isRemoved) throw new Error('the storage is removed');
  };
  const openRoot = (): Promise<FileSystemDirectoryHandle> => {
    assertThere();
    return openFolder(folder);
  };
  const startWorker: OpfsUnderTest['startWorker'] = (options) => {
    assertThere();
    const worker = start(JSON.stringify({ folder, lock, ...options } satisfies OpfsTestOptions));
    workers.add(worker);
    return worker;
  };
  return {
    folder,
    lock,
    startWorker,
    // eslint-disable-next-line @typescript-eslint/require-await -- a removed storage is a rejection
    open: async (fault) => connectStorage(startWorker(fault && { fault })),
    async interruptWrite(path, data, arrived) {
      const root = await openRoot();
      const before = await filesIn(root);
      const worker = startWorker({
        fault: arrived === data.length ? { kind: 'stop-before-move' } : { kind: 'stop', arrived },
      });
      const stopped = new Promise<void>((resolve) => {
        worker.addEventListener('message', ({ data: message }: MessageEvent<unknown>) => {
          if (message === 'stopped') resolve();
        });
      });
      void connectStorage(worker).write(path, data, 'replace');
      await stopped;
      worker.terminate();
      const left = (await filesIn(root)).filter((file) => !before.includes(file));
      if (left.length !== 1) throw new Error(`the write left ${String(left.length)} files`);
      for (const file of left) await released(root, file);
    },
    async plant(name, data) {
      const file = await (await openRoot()).getFileHandle(name, { create: true });
      const writable = await file.createWritable();
      await writable.write(new Uint8Array(data));
      await writable.close();
    },
    filesOnDevice: async () => filesIn(await openRoot()),
    async dispose() {
      isRemoved = true;
      for (const worker of workers) worker.terminate();
      workers.clear();
      await removeFolder(folder);
    },
  };
}

/** What only this file system can get wrong, each of it seen in one browser or feared of one. */
export const OPFS_CHECKS: readonly StorageCheck<OpfsUnderTest>[] = [
  {
    name: 'STO-02 a write never replaces a folder, nor ends up inside it',
    async run(storage, same) {
      const [fs, other] = [await storage.open(), await storage.open()];
      for (let round = 0; round < 20; round += 1) {
        const file = `${String(round)}/file`;
        const [one, two] = await Promise.all([
          fs.write(String(round), bytesOf(20_000), 'replace'),
          other.write(file, bytesOf(10), 'replace'),
        ]);
        // Whichever came first; the other one was told.
        same([one, two], one.ok ? [DONE, refusal('wrong-kind')] : [refusal('wrong-kind'), DONE]);
        same((await fs.read(file, NO_LIMIT)).ok, two.ok);
      }
      same((await storage.filesOnDevice()).length, 20);
    },
  },
  {
    name: 'STO-02 a file that is being read is replaced only afterwards',
    async run(storage, same) {
      const [fs, reader] = [await storage.open(), await storage.open({ kind: 'hold-read' })];
      await fs.write('a', bytesOf(300, 1), 'replace');
      const channel = new BroadcastChannel(storage.folder);
      const reading = nextMessage(channel);
      const read = reader.read('a', NO_LIMIT);
      await reading;
      let isWritten = false;
      const write = fs.write('a', bytesOf(200, 2), 'replace').then((written) => {
        isWritten = true;
        return written;
      });
      // Until the write waits for its turn, or has not waited at all.
      await retry(async () => {
        const { pending = [] } = await navigator.locks.query();
        const isWaiting = pending.some(({ name }) => name === storage.lock);
        if (!isWaiting && !isWritten) throw new Error('still writing');
      });
      channel.postMessage('go on');
      channel.close();
      same(await read, { ok: true, value: bytesOf(300, 1) });
      same(await write, DONE);
      same(await fs.read('a', NO_LIMIT), { ok: true, value: bytesOf(200, 2) });
    },
  },
  {
    name: 'STO-02 a worker that hangs can be closed, and its call fails',
    async run(storage, same) {
      const hanging = await storage.open({ kind: 'stop-before-move' });
      const write = hanging.write('a', bytesOf(10), 'create');
      await retry(async () => {
        if ((await storage.filesOnDevice()).length !== 1) throw new Error('nothing is stored');
      });
      hanging.close();
      same(await write, refusal('failed'));
      const fs = await storage.open();
      same(await fs.write('a', bytesOf(10), 'create'), DONE);
    },
  },
  {
    name: 'STO-02 finds every leftover in a large folder',
    async run(storage, same) {
      const root = await openFolder(storage.folder);
      const names = Array.from({ length: 1_100 }, (_, index) =>
        index % 10 === 0 ? `${String(index)}.loro` : `.scholion-${String(index)}.tmp`,
      );
      await Promise.all(names.map((name) => root.getFileHandle(name, { create: true })));
      const fs = await storage.open();
      const list = await fs.list('');
      same(list.ok && list.value.length, 110);
      same(await fs.tidy('', Number.POSITIVE_INFINITY), DONE);
      same((await storage.filesOnDevice()).length, 110);
    },
  },
  {
    name: 'STO-02 leaves the file of a write that is still going on, and says so',
    async run(storage, same) {
      const worker = storage.startWorker({ fault: { kind: 'stop', arrived: 5 } });
      const stopped = nextMessage(worker);
      void connectStorage(worker).write('a/1', bytesOf(10), 'replace');
      await stopped;
      await storage.interruptWrite('a/2', bytesOf(10), 10);
      const fs = await storage.open();
      same(await fs.tidy('', Number.POSITIVE_INFINITY), refusal('failed'));
      same((await storage.filesOnDevice()).length, 1);
      worker.terminate();
      await retry(async () => {
        const tidied = await fs.tidy('', Number.POSITIVE_INFINITY);
        if (!tidied.ok) throw new Error(tidied.error.code);
      });
      same(await storage.filesOnDevice(), []);
    },
  },
];
