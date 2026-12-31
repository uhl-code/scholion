// What every storage adapter has to do (docs/tech/storage-sync.md#what-every-adapter-promises), as
// checks that need no test runner: `describeStorage` makes tests of them, and the page /dev/storage
// runs them on the device it is opened on.
import type { StorageEntry, StorageError, VaultFS } from '../storage.ts';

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

/** Fails the check where the two differ, as `expect(actual).toEqual(expected)` does. */
export type Same = (actual: unknown, expected: unknown) => void;

export interface StorageCheck<Storage extends StorageUnderTest = StorageUnderTest> {
  /** What it promises, after the ID of the feature. */
  readonly name: string;
  /** Needs a storage of its own. */
  run(storage: Storage, same: Same): Promise<void>;
}

/** Bytes that differ from place to place and from one `seed` to the next. */
export function bytesOf(length: number, seed = 0): Uint8Array<ArrayBuffer> {
  return Uint8Array.from({ length }, (_, index) => index * 31 + (index >> 8) + seed);
}

export const DONE = { ok: true, value: undefined };
export const refusal = (code: StorageError['code']): unknown => ({ ok: false, error: { code } });

/** What came of several calls, in no order: of two at the same time either may be first. */
const outcomes = (
  ...answers: readonly ({ readonly ok: true } | { readonly ok: false; error: StorageError })[]
): string[] => answers.map((answer) => (answer.ok ? 'done' : answer.error.code)).toSorted();

/** An adapter on the storage, with the questions that most checks ask it. */
async function openTools(storage: StorageUnderTest, same: Same) {
  const fs = await storage.open();
  const listed = async (folder: string): Promise<readonly StorageEntry[]> => {
    const list = await fs.list(folder);
    if (!list.ok) throw new Error(list.error.code);
    return list.value;
  };
  return {
    fs,
    listed,
    names: async (folder: string) => (await listed(folder)).map(({ name }) => name),
    /** The content of a file, or why there is none. */
    stored: async (path: string) => {
      const read = await fs.read(path, NO_LIMIT);
      return read.ok ? read.value : read.error.code;
    },
    /** When a file was written. */
    modified: async (folder: string) => {
      const [entry] = await listed(folder);
      return entry?.kind === 'file' ? entry.modified : Number.NaN;
    },
    write: async (path: string, data: Uint8Array) => {
      same(await fs.write(path, data, 'replace'), DONE);
    },
  };
}

const basics: readonly StorageCheck[] = [
  ...[0, 1, 200_000].map((length) => ({
    name: `STO-02 returns the ${String(length)} bytes that were written`,
    async run(storage: StorageUnderTest, same: Same) {
      const { write, stored } = await openTools(storage, same);
      const data = bytesOf(length);
      await write(PATH, data);
      same(await stored(PATH), bytesOf(length));
      const other = await openTools(storage, same);
      same(await other.stored(PATH), bytesOf(length));
    },
  })),
  {
    name: 'STO-02 replaces a file as a whole',
    async run(storage, same) {
      const { write, stored, names } = await openTools(storage, same);
      await write(PATH, bytesOf(1_000));
      await write(PATH, bytesOf(10, 7));
      same(await stored(PATH), bytesOf(10, 7));
      same(await names(FOLDER), ['1-1.loro']);
    },
  },
  {
    name: 'STO-02 gives the caller bytes of their own',
    async run(storage, same) {
      const { fs, write, stored } = await openTools(storage, same);
      const data = bytesOf(10);
      await write(PATH, data);
      data.fill(0xff);
      const read = await fs.read(PATH, NO_LIMIT);
      if (read.ok) read.value.fill(0xff);
      same(await stored(PATH), bytesOf(10));
    },
  },
  {
    name: 'STO-02 lists what is directly in a folder, by name',
    async run(storage, same) {
      const { write, listed, names } = await openTools(storage, same);
      await write('b/2.loro', bytesOf(20));
      await write('b/10.loro', bytesOf(10));
      await write('b/c/d.loro', bytesOf(5));
      await write('a.json', bytesOf(1));
      const withoutTime = async (folder: string) =>
        (await listed(folder)).map((entry) =>
          entry.kind === 'file' ? { ...entry, modified: typeof entry.modified } : entry,
        );
      same(await withoutTime(''), [
        { kind: 'file', name: 'a.json', bytes: 1, modified: 'number' },
        { kind: 'folder', name: 'b' },
      ]);
      same(await withoutTime('b'), [
        { kind: 'file', name: '10.loro', bytes: 10, modified: 'number' },
        { kind: 'file', name: '2.loro', bytes: 20, modified: 'number' },
        { kind: 'folder', name: 'c' },
      ]);
      same(await names('b/c'), ['d.loro']);
    },
  },
  {
    name: 'STO-02 finds nothing in a folder that is not there',
    async run(storage, same) {
      const { listed } = await openTools(storage, same);
      same(await listed(''), []);
      same(await listed('.scholion/snapshots'), []);
    },
  },
  {
    name: 'STO-02 tells a missing file from every other failure',
    async run(storage, same) {
      const { fs, write, names } = await openTools(storage, same);
      await write(PATH, bytesOf(1));
      same(await fs.read('missing', NO_LIMIT), refusal('not-found'));
      same(await fs.remove('missing'), refusal('not-found'));
      same(await fs.rename('missing', 'other'), refusal('not-found'));
      same(await fs.rename('missing', 'missing'), refusal('not-found'));
      same(await names(''), ['.scholion']);
    },
  },
  {
    name: 'STO-02 reads no file above the limit',
    async run(storage, same) {
      const { fs, write } = await openTools(storage, same);
      await write(PATH, bytesOf(1_000));
      same(await fs.read(PATH, 1_000), { ok: true, value: bytesOf(1_000) });
      same(await fs.read(PATH, 999), { ok: false, error: { code: 'too-large', bytes: 1_000 } });
    },
  },
  {
    name: 'STO-02 takes no folder for a file and no file for a folder',
    async run(storage, same) {
      const { fs, write, stored } = await openTools(storage, same);
      const refused = refusal('wrong-kind');
      await write('a/b', bytesOf(3));
      same(await fs.read('a', NO_LIMIT), refused);
      same(await fs.write('a', bytesOf(1), 'replace'), refused);
      same(await fs.remove('a'), refused);
      same(await fs.rename('a', 'z'), refused);
      same(await fs.write('a/b/c', bytesOf(1), 'replace'), refused);
      same(await fs.list('a/b'), refused);
      same(await fs.read('a/b/c', NO_LIMIT), refused);
      same(await fs.remove('a/b/c'), refused);
      same(await fs.rename('a/b/c', 'z'), refused);
      same(await stored('a/b'), bytesOf(3));
    },
  },
  {
    name: 'STO-02 removes one file and nothing else',
    async run(storage, same) {
      const { fs, write, stored, names } = await openTools(storage, same);
      await write('a/1', bytesOf(1));
      await write('a/2', bytesOf(2));
      same(await fs.remove('a/1'), DONE);
      same(await stored('a/1'), 'not-found');
      same(await names('a'), ['2']);
    },
  },
  {
    name: 'STO-02 moves a file, but never over another',
    async run(storage, same) {
      const { fs, write, stored } = await openTools(storage, same);
      await write('a/1', bytesOf(1));
      await write('a/2', bytesOf(2));
      same(await fs.rename('a/1', 'a/2'), refusal('exists'));
      same(await fs.rename('a/2', 'a'), refusal('exists'));
      same(await fs.rename('a/1', 'a/2/3'), refusal('wrong-kind'));
      same(await stored('a/1'), bytesOf(1));
      same(await stored('a/2'), bytesOf(2));
      same(await fs.rename('a/1', 'b/c/1'), DONE);
      same(await fs.rename('a/2', 'a/2'), DONE);
      same(await stored('a/1'), 'not-found');
      same(await stored('b/c/1'), bytesOf(1));
      same(await stored('a/2'), bytesOf(2));
    },
  },
];

const REFUSED = ['', '/a', 'a/', 'a//b', '.', '..', '../a', 'a/../../b', 'a/./b', 'a\\..\\b'];
const REFUSED_NAMES = ['C:/a', 'a:b', 'a. /b', 'nul', '.SCHOLION/a', '.scholion-0.tmp'];
const paths: readonly StorageCheck[] = [
  ...[...REFUSED, ...REFUSED_NAMES].map((path) => ({
    name: `STO-02 refuses the path "${path}"`,
    async run(storage: StorageUnderTest, same: Same) {
      const { fs, write, names } = await openTools(storage, same);
      await write('b', bytesOf(1));
      const refused = refusal('invalid-path');
      same(await fs.read(path, NO_LIMIT), refused);
      same(await fs.write(path, bytesOf(1), 'replace'), refused);
      same(await fs.remove(path), refused);
      same(await fs.rename(path, 'c'), refused);
      same(await fs.rename('b', path), refused);
      if (path !== '') same(await fs.list(path), refused);
      same(await names(''), ['b']);
    },
  })),
  {
    name: 'STO-02 lists what another program called in a way that no path can',
    async run(storage, same) {
      await storage.plant('aux.md', bytesOf(3));
      const { fs, names } = await openTools(storage, same);
      same(await names(''), ['aux.md']);
      same(await fs.read('aux.md', NO_LIMIT), refusal('invalid-path'));
    },
  },
];

const simultaneous = [
  { from: 'one window', second: (_: StorageUnderTest, fs: VaultFS) => Promise.resolve(fs) },
  { from: 'two windows', second: (storage: StorageUnderTest) => storage.open() },
].flatMap(({ from, second }): StorageCheck[] => [
  {
    name: `STO-02 of simultaneous writes from ${from}, one is stored whole`,
    async run(storage, same) {
      const { fs, stored } = await openTools(storage, same);
      const other = await second(storage, fs);
      const answers = await Promise.all([
        fs.write(PATH, bytesOf(50_000, 1), 'replace'),
        other.write(PATH, bytesOf(40_000, 2), 'replace'),
      ]);
      same(answers, [DONE, DONE]);
      const content = await stored(PATH);
      const isFirst = content.length === 50_000;
      same(content, isFirst ? bytesOf(50_000, 1) : bytesOf(40_000, 2));
      same(await storage.filesOnDevice(), [PATH]);
    },
  },
  {
    name: `STO-02 of simultaneous writes from ${from}, only one creates the file`,
    async run(storage, same) {
      const { fs, stored } = await openTools(storage, same);
      const other = await second(storage, fs);
      const [one, two] = await Promise.all([
        fs.write(PATH, bytesOf(10, 1), 'create'),
        other.write(PATH, bytesOf(10, 2), 'create'),
      ]);
      same(outcomes(one, two), ['done', 'exists']);
      same(await fs.write(PATH, bytesOf(10, 3), 'create'), refusal('exists'));
      same(await stored(PATH), bytesOf(10, one.ok ? 1 : 2));
      same(await storage.filesOnDevice(), [PATH]);
    },
  },
]);

const interrupted = [
  { when: 'nothing', arrived: 0 },
  { when: 'a part', arrived: 6_000 },
  { when: 'everything', arrived: 10_000 },
].flatMap(({ when, arrived }): StorageCheck[] => [
  {
    name: `STO-02 a partial write never yields a readable corrupt file (ended when ${when} had arrived)`,
    async run(storage, same) {
      await storage.interruptWrite(PATH, bytesOf(10_000), arrived);
      const { write, stored, names } = await openTools(storage, same);
      same(await stored(PATH), 'not-found');
      same(await names(FOLDER), []);
      await write(PATH, bytesOf(10));
      same(await stored(PATH), bytesOf(10));
    },
  },
  {
    name: `STO-02 the file that was there before is still whole (ended when ${when} had arrived)`,
    async run(storage, same) {
      const before = await openTools(storage, same);
      await before.write(PATH, bytesOf(300));
      await storage.interruptWrite(PATH, bytesOf(10_000, 5), arrived);
      const { stored, names } = await openTools(storage, same);
      same(await stored(PATH), bytesOf(300));
      same(await names(FOLDER), ['1-1.loro']);
    },
  },
]);

const upkeep: readonly StorageCheck[] = [
  {
    name: 'STO-02 removes what interrupted writes left, where and when it is told to',
    async run(storage, same) {
      const whole = ['a/2', 'a/b/1', 'ab/3'];
      const before = await openTools(storage, same);
      for (const path of whole) await before.write(path, bytesOf(10));
      // Before any of the interrupted writes.
      const early = await before.modified('a');
      for (const path of whole) await storage.interruptWrite(path, bytesOf(1_000, 5), 500);
      /** The folders with leftovers, whose own names are random. */
      const left = async (): Promise<string[]> =>
        (await storage.filesOnDevice())
          .filter((path) => !whole.includes(path))
          .map((path) => path.slice(0, path.lastIndexOf('/')))
          .toSorted();
      const { fs, stored } = await openTools(storage, same);

      same(await left(), ['a', 'a/b', 'ab']);
      same(await fs.tidy('', early), DONE);
      same(await left(), ['a', 'a/b', 'ab']);
      same(await fs.tidy('a', Number.POSITIVE_INFINITY), DONE);
      same(await left(), ['ab']);
      same(await fs.tidy('missing', Number.POSITIVE_INFINITY), DONE);
      same(await fs.tidy('', Number.POSITIVE_INFINITY), DONE);
      same((await storage.filesOnDevice()).toSorted(), whole);
      for (const path of whole) same(await stored(path), bytesOf(10));
      same(await fs.tidy('../a', Number.POSITIVE_INFINITY), refusal('invalid-path'));
    },
  },
  {
    name: 'STO-02 a file that is written again is not older than before',
    async run(storage, same) {
      const { write, modified } = await openTools(storage, same);
      await write(PATH, bytesOf(1));
      const before = await modified(FOLDER);
      await write(PATH, bytesOf(2));
      same((await modified(FOLDER)) >= before, true);
    },
  },
  {
    name: 'STO-01 says whether the browser may clear it',
    async run(storage, same) {
      const { fs } = await openTools(storage, same);
      const answer = await fs.persistence();
      same(['persistent', 'best-effort', 'unknown'].includes(answer), true);
    },
  },
];

export const STORAGE_CHECKS: readonly StorageCheck[] = [
  ...basics,
  ...paths,
  ...simultaneous,
  ...interrupted,
  ...upkeep,
];
