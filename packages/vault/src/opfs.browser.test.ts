// The browser's private file system in each engine, through the worker as the app uses it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectStorage, type StorageConnection } from './connect-storage.ts';
import { type ProjectStorage, readDataFile, writeDataFile } from './data-file.ts';
import type { StorageError } from './storage.ts';
import { bytesOf, describeStorage, type StorageUnderTest } from './testing/contract.ts';
import { UPDATE } from './testing/data-files.ts';
import type { OpfsTestOptions } from './testing/opfs-worker.ts';

const NO_LIMIT = Number.MAX_SAFE_INTEGER;
const DONE = { ok: true, value: undefined };
const refusal = (code: StorageError['code']): unknown => ({ ok: false, error: { code } });

const workers = new Set<Worker>();
let count = 0;

function startWorker(options: OpfsTestOptions): Worker {
  const worker = new Worker(new URL('./testing/opfs-worker.ts', import.meta.url), {
    type: 'module',
    name: JSON.stringify(options),
  });
  workers.add(worker);
  return worker;
}

const openRoot = async (folder: string): Promise<FileSystemDirectoryHandle> =>
  (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true });

async function filesIn(folder: FileSystemDirectoryHandle, path = ''): Promise<string[]> {
  const files: string[] = [];
  for await (const [name, handle] of folder.entries()) {
    if (handle.kind === 'file') files.push(path + name);
    else files.push(...(await filesIn(handle, `${path}${name}/`)));
  }
  return files;
}

/** The browser gives the files of a worker free some time after it has ended. */
const RELEASE = { timeout: 5_000, interval: 5 };

async function removeAll(folder: string): Promise<void> {
  const root = await navigator.storage.getDirectory();
  await vi.waitFor(() => root.removeEntry(folder, { recursive: true }), RELEASE);
}

/** Waits until nobody has a file open for writing. */
async function released(folder: FileSystemDirectoryHandle, path: string): Promise<void> {
  const parts = path.split('/');
  const name = parts.pop() ?? '';
  let parent = folder;
  for (const part of parts) parent = await parent.getDirectoryHandle(part);
  const file = await parent.getFileHandle(name);
  await vi.waitFor(async () => {
    const writable = await file.createWritable({ keepExistingData: true });
    await writable.abort();
  }, RELEASE);
}

interface OpfsUnderTest extends StorageUnderTest {
  open(fault?: OpfsTestOptions['fault']): Promise<StorageConnection>;
  readonly folder: string;
}

function createStorage(): OpfsUnderTest {
  count += 1;
  const folder = `test-${String(count)}`;
  return {
    folder,
    open: (fault) =>
      Promise.resolve(connectStorage(startWorker({ folder, ...(fault && { fault }) }))),
    async interruptWrite(path, data, arrived) {
      const worker = startWorker({
        folder,
        fault: arrived === data.length ? { kind: 'stop-before-move' } : { kind: 'stop', arrived },
      });
      const root = await openRoot(folder);
      const before = await filesIn(root);
      const stopped = new Promise<void>((resolve) => {
        worker.addEventListener('message', ({ data: message }: MessageEvent<unknown>) => {
          if (message === 'stopped') resolve();
        });
      });
      void connectStorage(worker).write(path, data, 'replace');
      await stopped;
      worker.terminate();
      const left = (await filesIn(root)).filter((file) => !before.includes(file));
      expect(left).toHaveLength(1);
      for (const file of left) await released(root, file);
    },
    async plant(name, data) {
      const file = await (await openRoot(folder)).getFileHandle(name, { create: true });
      const writable = await file.createWritable();
      await writable.write(new Uint8Array(data));
      await writable.close();
    },
    filesOnDevice: async () => filesIn(await openRoot(folder)),
    async dispose() {
      for (const worker of workers) worker.terminate();
      workers.clear();
      await openRoot(folder);
      await removeAll(folder);
    },
  };
}

describeStorage('OPFS', () => Promise.resolve(createStorage()));

describe('storage in the browser', () => {
  let storage: OpfsUnderTest | undefined;
  afterEach(async () => {
    await storage?.dispose?.();
    storage = undefined;
  });

  it.each([
    ['full', 'full'],
    ['full-in-silence', 'full'],
    ['no-move', 'failed'],
  ] as const)(
    'STO-02 a write that fails (%s) changes nothing and leaves nothing behind',
    async (kind, code) => {
      storage = createStorage();
      const fs = await storage.open();
      await fs.write('a/1', bytesOf(10), 'replace');
      const failing = await storage.open({ kind });
      expect(await failing.write('a/1', bytesOf(1_000), 'replace')).toEqual(refusal(code));
      expect(await failing.write('a/2', bytesOf(1_000), 'create')).toEqual(refusal(code));
      expect(await fs.read('a/1', NO_LIMIT)).toEqual({ ok: true, value: bytesOf(10) });
      expect(await storage.filesOnDevice()).toEqual(['a/1']);
    },
  );

  it('STO-02 stores a file whole if the device takes it piece by piece', async () => {
    storage = createStorage();
    const fs = await storage.open({ kind: 'slow' });
    expect(await fs.write('a', bytesOf(4_500), 'replace')).toEqual(DONE);
    expect(await fs.read('a', NO_LIMIT)).toEqual({ ok: true, value: bytesOf(4_500) });
  });

  it('STO-02 a write never replaces a folder, nor ends up inside it', async () => {
    storage = createStorage();
    const [fs, other] = [await storage.open(), await storage.open()];
    for (let round = 0; round < 20; round += 1) {
      const file = `${String(round)}/file`;
      const [one, two] = await Promise.all([
        fs.write(String(round), bytesOf(20_000), 'replace'),
        other.write(file, bytesOf(10), 'replace'),
      ]);
      // Whichever came first; the other one was told.
      expect([one, two]).toContainEqual(DONE);
      expect([one, two]).toContainEqual(refusal('wrong-kind'));
      expect((await fs.read(file, NO_LIMIT)).ok).toBe(two.ok);
    }
    expect(await storage.filesOnDevice()).toHaveLength(20);
  });

  it('STO-02 a file that is being read is replaced only afterwards', async () => {
    storage = createStorage();
    const [fs, reader] = [await storage.open(), await storage.open({ kind: 'hold-read' })];
    await fs.write('a', bytesOf(300, 1), 'replace');
    const channel = new BroadcastChannel(storage.folder);
    const reading = new Promise((resolve) => {
      channel.addEventListener('message', resolve, { once: true });
    });
    const read = reader.read('a', NO_LIMIT);
    await reading;
    let isWritten = false;
    const write = fs.write('a', bytesOf(200, 2), 'replace').then((written) => {
      isWritten = true;
      return written;
    });
    // Until the write waits for its turn, or has not waited at all.
    await vi.waitFor(async () => {
      const { pending = [] } = await navigator.locks.query();
      if (pending.length === 0 && !isWritten) throw new Error('still writing');
    }, RELEASE);
    channel.postMessage('go on');
    channel.close();
    expect(await read).toEqual({ ok: true, value: bytesOf(300, 1) });
    expect(await write).toEqual(DONE);
    expect(await fs.read('a', NO_LIMIT)).toEqual({ ok: true, value: bytesOf(200, 2) });
  });

  it.each([
    ['SecurityError', 'denied'],
    ['NotFoundError', 'failed'],
  ] as const)(
    'STO-02 storage that cannot be reached (%s) never looks empty',
    async (error, code) => {
      storage = createStorage();
      const fs = await storage.open({ kind: 'no-root', error });
      const answers = await Promise.all([
        fs.read('a', NO_LIMIT),
        fs.write('a', bytesOf(1), 'replace'),
        fs.list(''),
        fs.list('projects'),
        fs.remove('a'),
        fs.rename('a', 'b'),
        fs.tidy('', 0),
      ]);
      expect(answers).toEqual(answers.map(() => refusal(code)));
    },
  );

  it('STO-02 a write that ends in an exception leaves nothing behind either', async () => {
    storage = createStorage();
    const fs = await storage.open({ kind: 'exception-in-move' });
    await expect(fs.write('a', bytesOf(10), 'create')).rejects.toThrow('move is not a function');
    expect(await storage.filesOnDevice()).toEqual([]);
  });

  it('STO-02 a worker with a bug is ended and holds up nobody', async () => {
    storage = createStorage();
    const { folder } = storage;
    const fs = await storage.open();
    await fs.write('a', bytesOf(10), 'replace');
    const worker = startWorker({ folder, fault: { kind: 'bug-before-move' } });
    worker.addEventListener('error', (event) => {
      event.preventDefault();
    });
    // It fails when the content is stored and the lock is taken.
    expect(await connectStorage(worker).write('a', bytesOf(10, 1), 'replace')).toEqual(
      refusal('failed'),
    );
    expect(await fs.write('a', bytesOf(10, 2), 'replace')).toEqual(DONE);
    expect(await fs.read('a', NO_LIMIT)).toEqual({ ok: true, value: bytesOf(10, 2) });
  });

  it('STO-02 a worker that hangs can be closed, and its call fails', async () => {
    storage = createStorage();
    const hanging = await storage.open({ kind: 'stop-before-move' });
    const write = hanging.write('a', bytesOf(10), 'create');
    await vi.waitFor(async () => {
      expect(await storage?.filesOnDevice()).toHaveLength(1);
    }, RELEASE);
    hanging.close();
    expect(await write).toEqual(refusal('failed'));
    expect(await (await storage.open()).write('a', bytesOf(10), 'create')).toEqual(DONE);
  });

  it('STO-02 a call fails if its turn never comes', async () => {
    storage = createStorage();
    const { folder } = storage;
    const fs = connectStorage(startWorker({ folder, patience: 100 }));
    await fs.write('a', bytesOf(10), 'create');
    let letGo: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      letGo = resolve;
    });
    await new Promise<void>((resolve) => {
      void navigator.locks.request('scholion-files', () => {
        resolve();
        return held;
      });
    });
    try {
      expect(await fs.read('a', NO_LIMIT)).toEqual(refusal('failed'));
      expect(await fs.write('a', bytesOf(5), 'replace')).toEqual(refusal('failed'));
    } finally {
      letGo();
    }
    expect(await fs.read('a', NO_LIMIT)).toEqual({ ok: true, value: bytesOf(10) });
  });

  it('STO-02 tidies past a file that cannot be read, and says so', async () => {
    storage = createStorage();
    for (const id of ['1', '2', '3']) await storage.plant(`.scholion-${id}.tmp`, bytesOf(1));
    const fs = await storage.open({ kind: 'unreadable', name: '.scholion-2.tmp' });
    expect(await fs.tidy('', Number.POSITIVE_INFINITY)).toEqual(refusal('failed'));
    expect(await storage.filesOnDevice()).toEqual(['.scholion-2.tmp']);
  });

  it('STO-02 finds every leftover in a large folder', async () => {
    storage = createStorage();
    const root = await openRoot(storage.folder);
    const names = Array.from({ length: 1_100 }, (_, index) =>
      index % 10 === 0 ? `${String(index)}.loro` : `.scholion-${String(index)}.tmp`,
    );
    await Promise.all(names.map((name) => root.getFileHandle(name, { create: true })));
    const fs = await storage.open();
    expect(await fs.list('')).toMatchObject({ ok: true, value: { length: 110 } });
    expect(await fs.tidy('', Number.POSITIVE_INFINITY)).toEqual(DONE);
    expect(await storage.filesOnDevice()).toHaveLength(110);
  }, 30_000);

  it('STO-02 every call fails if the worker does not start', async () => {
    const worker = new Worker(new URL('./testing/broken-worker.ts', import.meta.url), {
      type: 'module',
    });
    // Otherwise the browser reports the error to the page as well.
    worker.addEventListener('error', (event) => {
      event.preventDefault();
    });
    const fs = connectStorage(worker);
    expect(await fs.list('')).toEqual(refusal('failed'));
    expect(await fs.write('a', bytesOf(1), 'create')).toEqual(refusal('failed'));
    worker.terminate();
  });

  it('STO-02 leaves the file of a write that is still going on, and says so', async () => {
    storage = createStorage();
    const { folder } = storage;
    const worker = startWorker({ folder, fault: { kind: 'stop', arrived: 5 } });
    const stopped = new Promise((resolve) => {
      worker.addEventListener('message', resolve, { once: true });
    });
    void connectStorage(worker).write('a/1', bytesOf(10), 'replace');
    await stopped;
    await storage.interruptWrite('a/2', bytesOf(10), 10);
    const fs = await storage.open();
    expect(await fs.tidy('', Number.POSITIVE_INFINITY)).toEqual(refusal('failed'));
    expect(await storage.filesOnDevice()).toHaveLength(1);
    worker.terminate();
    await vi.waitFor(async () => {
      expect(await fs.tidy('', Number.POSITIVE_INFINITY)).toEqual(DONE);
    }, RELEASE);
    expect(await storage.filesOnDevice()).toEqual([]);
  });

  it('STO-02 keeps data files, and their checksum finds damage', async () => {
    storage = createStorage();
    const project: ProjectStorage = {
      fs: await storage.open(),
      folder: 'projects/prj-0000test',
      encryption: 'none',
    };
    const name = 'sync/dev-0000test/1-1.loro';
    expect(await writeDataFile(project, name, UPDATE)).toEqual(DONE);
    expect(await readDataFile(project, name)).toEqual({ ok: true, value: UPDATE });

    const path = `${project.folder}/.scholion/${name}`;
    const stored = await project.fs.read(path, NO_LIMIT);
    if (!stored.ok) throw new Error(stored.error.code);
    stored.value.set([(stored.value.at(-1) ?? 0) ^ 1], stored.value.length - 1);
    expect(await project.fs.write(path, stored.value, 'replace')).toEqual(DONE);
    expect(await readDataFile(project, name)).toEqual({ ok: false, error: { code: 'damaged' } });
  });

  it('STO-01 the worker of the app stores in the root of the storage', async () => {
    const worker = new Worker(new URL('./storage-worker.ts', import.meta.url), { type: 'module' });
    const fs = connectStorage(worker);
    const root = await navigator.storage.getDirectory();
    try {
      expect(await fs.write('projects/prj-0000test/a', bytesOf(10), 'create')).toEqual(DONE);
      expect(await filesIn(await root.getDirectoryHandle('projects'))).toEqual(['prj-0000test/a']);
      expect(await fs.persistence()).toBe('best-effort');
    } finally {
      worker.terminate();
      await removeAll('projects');
    }
  });
});
