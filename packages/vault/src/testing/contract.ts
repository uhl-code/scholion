// What every storage adapter has to do (docs/tech/storage-sync.md#what-every-adapter-promises). An
// adapter's own test calls `describeStorage` with a way to open it on an empty storage.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StorageEntry, VaultFS } from '../storage.ts';

const NO_LIMIT = Number.MAX_SAFE_INTEGER;
const PATH = '.scholion/sync/dev-0000test/1-1.loro';
const FOLDER = '.scholion/sync/dev-0000test';

/** One storage, empty at first. */
export interface StorageUnderTest {
  /** An adapter on it, new each time, as after a restart of the app or in another window. */
  open(): Promise<VaultFS>;
  /**
   * Writes with an adapter of its own that is gone, like an app that was closed by force, once
   * `arrived` bytes are stored: all of them means that only the last step is missing.
   */
  interruptWrite(path: string, data: Uint8Array, arrived: number): Promise<void>;
  /** Stores a file directly below the root, as another program does, without asking an adapter. */
  plant(name: string, data: Uint8Array): Promise<void>;
  /** The paths of all files that are really there, those that adapters hide among them. */
  filesOnDevice(): Promise<readonly string[]>;
  /** Removes the storage. */
  dispose?(): Promise<void>;
}

/** Bytes that differ from place to place and from one `seed` to the next. */
export function bytesOf(length: number, seed = 0): Uint8Array<ArrayBuffer> {
  return Uint8Array.from({ length }, (_, index) => index * 31 + (index >> 8) + seed);
}

export function describeStorage(name: string, create: () => Promise<StorageUnderTest>): void {
  describe(`${name} keeps the contract of VaultFS`, () => {
    let storage: StorageUnderTest;
    let fs: VaultFS;

    beforeEach(async () => {
      storage = await create();
      fs = await storage.open();
    });
    afterEach(async () => {
      await storage.dispose?.();
    });

    const stored = async (path: string, from = fs): Promise<number[] | string> => {
      const read = await from.read(path, NO_LIMIT);
      return read.ok ? [...read.value] : read.error.code;
    };
    const listed = async (folder: string, from = fs): Promise<readonly StorageEntry[]> => {
      const list = await from.list(folder);
      if (!list.ok) throw new Error(list.error.code);
      return list.value;
    };
    const names = async (folder: string, from = fs): Promise<string[]> =>
      (await listed(folder, from)).map((entry) => entry.name);
    const write = async (path: string, data: Uint8Array): Promise<void> => {
      expect(await fs.write(path, data, 'replace')).toEqual({ ok: true, value: undefined });
    };
    const refusal = (code: string): unknown => ({ ok: false, error: { code } });

    it.each([0, 1, 200_000])('STO-02 returns the %i bytes that were written', async (length) => {
      const data = bytesOf(length);
      await write(PATH, data);
      expect(await stored(PATH)).toEqual([...data]);
      expect(await stored(PATH, await storage.open())).toEqual([...data]);
    });

    it('STO-02 replaces a file as a whole', async () => {
      await write(PATH, bytesOf(1_000));
      await write(PATH, bytesOf(10, 7));
      expect(await stored(PATH)).toEqual([...bytesOf(10, 7)]);
      expect(await names(FOLDER)).toEqual(['1-1.loro']);
    });

    it('STO-02 gives the caller bytes of their own', async () => {
      const data = bytesOf(10);
      await write(PATH, data);
      data.fill(0xff);
      const read = await fs.read(PATH, NO_LIMIT);
      if (read.ok) read.value.fill(0xff);
      expect(await stored(PATH)).toEqual([...bytesOf(10)]);
    });

    it('STO-02 lists what is directly in a folder, by name', async () => {
      await write('b/2.loro', bytesOf(20));
      await write('b/10.loro', bytesOf(10));
      await write('b/c/d.loro', bytesOf(5));
      await write('a.json', bytesOf(1));
      const modified: unknown = expect.any(Number);
      expect(await listed('')).toEqual([
        { kind: 'file', name: 'a.json', bytes: 1, modified },
        { kind: 'folder', name: 'b' },
      ]);
      expect(await listed('b')).toEqual([
        { kind: 'file', name: '10.loro', bytes: 10, modified },
        { kind: 'file', name: '2.loro', bytes: 20, modified },
        { kind: 'folder', name: 'c' },
      ]);
      expect(await names('b/c')).toEqual(['d.loro']);
    });

    it('STO-02 finds nothing in a folder that is not there', async () => {
      expect(await listed('')).toEqual([]);
      expect(await listed('.scholion/snapshots')).toEqual([]);
    });

    it('STO-02 tells a missing file from every other failure', async () => {
      await write(PATH, bytesOf(1));
      expect(await fs.read('missing', NO_LIMIT)).toEqual(refusal('not-found'));
      expect(await fs.remove('missing')).toEqual(refusal('not-found'));
      expect(await fs.rename('missing', 'other')).toEqual(refusal('not-found'));
      expect(await fs.rename('missing', 'missing')).toEqual(refusal('not-found'));
      expect(await names('')).toEqual(['.scholion']);
    });

    it('STO-02 reads no file above the limit', async () => {
      await write(PATH, bytesOf(1_000));
      expect(await fs.read(PATH, 1_000)).toEqual({ ok: true, value: bytesOf(1_000) });
      expect(await fs.read(PATH, 999)).toEqual({
        ok: false,
        error: { code: 'too-large', bytes: 1_000 },
      });
    });

    it('STO-02 takes no folder for a file and no file for a folder', async () => {
      await write('a/b', bytesOf(3));
      expect(await fs.read('a', NO_LIMIT)).toEqual(refusal('wrong-kind'));
      expect(await fs.write('a', bytesOf(1), 'replace')).toEqual(refusal('wrong-kind'));
      expect(await fs.remove('a')).toEqual(refusal('wrong-kind'));
      expect(await fs.rename('a', 'z')).toEqual(refusal('wrong-kind'));
      expect(await fs.write('a/b/c', bytesOf(1), 'replace')).toEqual(refusal('wrong-kind'));
      expect(await fs.list('a/b')).toEqual(refusal('wrong-kind'));
      expect(await fs.read('a/b/c', NO_LIMIT)).toEqual(refusal('wrong-kind'));
      expect(await fs.remove('a/b/c')).toEqual(refusal('wrong-kind'));
      expect(await fs.rename('a/b/c', 'z')).toEqual(refusal('wrong-kind'));
      expect(await stored('a/b')).toEqual([...bytesOf(3)]);
    });

    it('STO-02 removes one file and nothing else', async () => {
      await write('a/1', bytesOf(1));
      await write('a/2', bytesOf(2));
      expect(await fs.remove('a/1')).toEqual({ ok: true, value: undefined });
      expect(await stored('a/1')).toBe('not-found');
      expect(await names('a')).toEqual(['2']);
    });

    it('STO-02 moves a file, but never over another', async () => {
      await write('a/1', bytesOf(1));
      await write('a/2', bytesOf(2));
      expect(await fs.rename('a/1', 'a/2')).toEqual(refusal('exists'));
      expect(await fs.rename('a/2', 'a')).toEqual(refusal('exists'));
      expect(await fs.rename('a/1', 'a/2/3')).toEqual(refusal('wrong-kind'));
      expect(await stored('a/1')).toEqual([...bytesOf(1)]);
      expect(await stored('a/2')).toEqual([...bytesOf(2)]);
      expect(await fs.rename('a/1', 'b/c/1')).toEqual({ ok: true, value: undefined });
      expect(await fs.rename('a/2', 'a/2')).toEqual({ ok: true, value: undefined });
      expect(await stored('a/1')).toBe('not-found');
      expect(await stored('b/c/1')).toEqual([...bytesOf(1)]);
      expect(await stored('a/2')).toEqual([...bytesOf(2)]);
    });

    const REFUSED = ['', '/a', 'a/', 'a//b', '.', '..', '../a', 'a/../../b', 'a/./b', 'a\\..\\b'];
    const REFUSED_NAMES = ['C:/a', 'a:b', 'a. /b', 'nul', '.SCHOLION/a', '.scholion-0.tmp'];
    it.each([...REFUSED, ...REFUSED_NAMES])('STO-02 refuses the path "%s"', async (path) => {
      await write('b', bytesOf(1));
      const refused = refusal('invalid-path');
      expect(await fs.read(path, NO_LIMIT)).toEqual(refused);
      expect(await fs.write(path, bytesOf(1), 'replace')).toEqual(refused);
      expect(await fs.remove(path)).toEqual(refused);
      expect(await fs.rename(path, 'c')).toEqual(refused);
      expect(await fs.rename('b', path)).toEqual(refused);
      if (path !== '') expect(await fs.list(path)).toEqual(refused);
      expect(await names('')).toEqual(['b']);
    });

    it('STO-02 lists what another program called in a way that no path can', async () => {
      await storage.plant('aux.md', bytesOf(3));
      expect(await names('')).toEqual(['aux.md']);
      expect(await fs.read('aux.md', NO_LIMIT)).toEqual(refusal('invalid-path'));
    });

    describe.each([
      ['window', () => Promise.resolve(fs)],
      ['window and another', () => storage.open()],
    ])('with simultaneous writes from one %s', (_, second) => {
      it('STO-02 one of them is stored whole', async () => {
        const [one, other] = [bytesOf(50_000, 1), bytesOf(40_000, 2)];
        const otherFs = await second();
        await Promise.all([fs.write(PATH, one, 'replace'), otherFs.write(PATH, other, 'replace')]);
        expect([[...one], [...other]]).toContainEqual(await stored(PATH));
        expect(await storage.filesOnDevice()).toEqual([PATH]);
      });

      it('STO-02 only one of them creates the file', async () => {
        const otherFs = await second();
        const [one, other] = await Promise.all([
          fs.write(PATH, bytesOf(10, 1), 'create'),
          otherFs.write(PATH, bytesOf(10, 2), 'create'),
        ]);
        expect([one, other]).toContainEqual({ ok: true, value: undefined });
        expect([one, other]).toContainEqual(refusal('exists'));
        expect(await fs.write(PATH, bytesOf(10, 3), 'create')).toEqual(refusal('exists'));
        expect(await stored(PATH)).toEqual([...bytesOf(10, one.ok ? 1 : 2)]);
        expect(await storage.filesOnDevice()).toEqual([PATH]);
      });
    });

    describe.each([
      ['nothing', 0],
      ['a part', 6_000],
      ['everything', 10_000],
    ])('after a write that ended when %s had arrived', (_, arrived) => {
      it('STO-02 a partial write never yields a readable corrupt file', async () => {
        await storage.interruptWrite(PATH, bytesOf(10_000), arrived);
        fs = await storage.open();
        expect(await stored(PATH)).toBe('not-found');
        expect(await names(FOLDER)).toEqual([]);
        await write(PATH, bytesOf(10));
        expect(await stored(PATH)).toEqual([...bytesOf(10)]);
      });

      it('STO-02 the file that was there before is still whole', async () => {
        await write(PATH, bytesOf(300));
        await storage.interruptWrite(PATH, bytesOf(10_000, 5), arrived);
        fs = await storage.open();
        expect(await stored(PATH)).toEqual([...bytesOf(300)]);
        expect(await names(FOLDER)).toEqual(['1-1.loro']);
      });
    });

    it('STO-02 removes what interrupted writes left, where and when it is told to', async () => {
      const whole = ['a/2', 'a/b/1', 'ab/3'];
      for (const path of whole) await write(path, bytesOf(10));
      const [entry] = await listed('a');
      // Before any of the interrupted writes.
      const early = entry?.kind === 'file' ? entry.modified : Number.NaN;
      for (const path of whole) await storage.interruptWrite(path, bytesOf(1_000, 5), 500);
      const left = async (): Promise<string[]> =>
        (await storage.filesOnDevice()).filter((path) => !whole.includes(path));
      fs = await storage.open();
      const done = { ok: true, value: undefined };

      expect(await left()).toHaveLength(3);
      expect(await fs.tidy('', early)).toEqual(done);
      expect(await left()).toHaveLength(3);
      expect(await fs.tidy('a', Number.POSITIVE_INFINITY)).toEqual(done);
      expect(await left()).toEqual([expect.stringMatching(/^ab\//u)]);
      expect(await fs.tidy('missing', Number.POSITIVE_INFINITY)).toEqual(done);
      expect(await fs.tidy('', Number.POSITIVE_INFINITY)).toEqual(done);
      expect((await storage.filesOnDevice()).toSorted()).toEqual(whole);
      for (const path of whole) expect(await stored(path)).toEqual([...bytesOf(10)]);
      expect(await fs.tidy('../a', Number.POSITIVE_INFINITY)).toEqual(refusal('invalid-path'));
    });

    it('STO-02 a file that is written again is not older than before', async () => {
      const modified = async (): Promise<number> => {
        const [entry] = await listed(FOLDER);
        return entry?.kind === 'file' ? entry.modified : Number.NaN;
      };
      await write(PATH, bytesOf(1));
      const before = await modified();
      await write(PATH, bytesOf(2));
      expect(await modified()).toBeGreaterThanOrEqual(before);
    });

    it('STO-01 says whether the browser may clear it', async () => {
      expect(['persistent', 'best-effort', 'unknown']).toContain(await fs.persistence());
    });
  });
}
