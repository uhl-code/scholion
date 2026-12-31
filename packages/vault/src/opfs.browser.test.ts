// The browser's private file system in each engine, through the worker as the app uses it.
import { afterEach, describe, expect, it } from 'vitest';
import { connectStorage } from './connect-storage.ts';
import { type ProjectStorage, readDataFile, writeDataFile } from './data-file.ts';
import { bytesOf, DONE, refusal } from './testing/contract.ts';
import { UPDATE } from './testing/data-files.ts';
import {
  canCheckDevice,
  DEVICE_CHECKS,
  findNameRules,
  runDeviceCheck,
  takeDevice,
} from './testing/device-check.ts';
import { describeChecks, describeStorage } from './testing/describe-storage.ts';
import {
  createOpfsStorage,
  openFolder,
  OPFS_CHECKS,
  type OpfsUnderTest,
  removeFolder,
  retry,
} from './testing/opfs-storage.ts';

const NO_LIMIT = Number.MAX_SAFE_INTEGER;

const startOpfsWorker = (name: string): Worker =>
  new Worker(new URL('./testing/opfs-worker.ts', import.meta.url), { type: 'module', name });

let count = 0;
function createStorage(): OpfsUnderTest {
  count += 1;
  return createOpfsStorage(`test-${String(count)}`, startOpfsWorker);
}

/** Holds a lock until the function it gives is called. */
async function hold(lock: string): Promise<() => void> {
  let letGo: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  await new Promise<void>((resolve) => {
    void navigator.locks.request(lock, () => {
      resolve();
      return held;
    });
  });
  return letGo;
}

/** What is still in the private file system under names that begin so. */
async function leftovers(prefix: string): Promise<string[]> {
  const names: string[] = [];
  for await (const name of (await navigator.storage.getDirectory()).keys()) names.push(name);
  return names.filter((name) => name.startsWith(prefix));
}

describeStorage('OPFS', () => Promise.resolve(createStorage()));
describeChecks('OPFS alone', OPFS_CHECKS, () => Promise.resolve(createStorage()));

describe('storage in the browser', () => {
  let storage: OpfsUnderTest | undefined;
  afterEach(async () => {
    await storage?.dispose();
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
    const fs = await storage.open();
    await fs.write('a', bytesOf(10), 'replace');
    const worker = storage.startWorker({ fault: { kind: 'bug-before-move' } });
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

  it('STO-02 a call fails if its turn never comes', async () => {
    storage = createStorage();
    const fs = connectStorage(storage.startWorker({ patience: 100 }));
    await fs.write('a', bytesOf(10), 'create');
    const letGo = await hold(storage.lock);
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

  it('STO-02 the check of a device says which promises are kept', async () => {
    const check = DEVICE_CHECKS.at(-1);
    if (check === undefined) throw new Error('there are no checks');
    expect(await runDeviceCheck(check, startOpfsWorker)).not.toHaveProperty('problem');
    const broken = { ...check, run: () => Promise.reject(new Error('not kept')) };
    expect(await runDeviceCheck(broken, startOpfsWorker)).toMatchObject({ problem: 'not kept' });
    expect(await leftovers('check-')).toEqual([]);
  });

  it('STO-02 the check of a device removes what a run left whose page was closed, and nothing else', async () => {
    const old = `check-${crypto.randomUUID()}`;
    const others = ['check-', 'check-me', `x${old}`];
    for (const name of [old, ...others]) {
      await (await openFolder(name)).getFileHandle('a', { create: true });
    }
    expect(await takeDevice(() => leftovers(old))).toEqual([]);
    expect((await leftovers('check-')).toSorted()).toEqual(['check-', 'check-me']);
    expect(await leftovers('xcheck-')).toHaveLength(1);
    for (const name of others) await removeFolder(name);
  });

  it('STO-02 one run at a time checks a device', async () => {
    const letGo = await hold('scholion-device-check');
    let isRunning = false;
    const run = takeDevice(() => {
      isRunning = true;
      return Promise.resolve('over');
    });
    const { pending = [] } = await navigator.locks.query();
    expect(pending.map(({ name }) => name)).toEqual(['scholion-device-check']);
    expect(isRunning).toBe(false);
    letGo();
    expect(await run).toBe('over');
    expect(canCheckDevice()).toBe(true);
  });

  it('STO-02 a check that has run out of time does not bring its storage back', async () => {
    const removed = createStorage();
    await removed.dispose();
    await expect(removed.open()).rejects.toThrow('the storage is removed');
    await expect(removed.filesOnDevice()).rejects.toThrow('the storage is removed');
    expect(await leftovers(removed.folder)).toEqual([]);
  });

  it('STO-02 the check of a device finds out which names it tells apart', async () => {
    storage = createStorage();
    const folder = await openFolder(storage.folder);
    const tells = async (one: string, other: string): Promise<boolean> => {
      await folder.getFileHandle(one, { create: true });
      return folder.getFileHandle(other).then(
        () => false,
        () => true,
      );
    };
    // It depends on the device as well as on the browser.
    expect(await findNameRules()).toEqual({
      tellsCase: await tells('a', 'A'),
      tellsNormalization: await tells('\u00E9', 'e\u0301'),
    });
    expect(await leftovers('check-')).toEqual([]);
  });

  it('STO-01 the worker of the app stores in the root of the storage', async () => {
    const worker = new Worker(new URL('./storage-worker.ts', import.meta.url), { type: 'module' });
    const fs = connectStorage(worker);
    const root = await navigator.storage.getDirectory();
    const letGo = await hold('scholion-files');
    try {
      // All windows of the app take turns with this lock.
      const write = fs.write('projects/prj-0000test/a', bytesOf(10), 'create');
      await retry(async () => {
        const { pending = [] } = await navigator.locks.query();
        if (!pending.some(({ name }) => name === 'scholion-files')) throw new Error('not waiting');
      });
      letGo();
      expect(await write).toEqual(DONE);
      const project = await (
        await root.getDirectoryHandle('projects')
      ).getDirectoryHandle('prj-0000test');
      expect((await (await project.getFileHandle('a')).getFile()).size).toBe(10);
      expect(await fs.persistence()).toBe('best-effort');
    } finally {
      letGo();
      worker.terminate();
      await removeFolder('projects');
    }
  });
});
