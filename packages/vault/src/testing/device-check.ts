// The checks of the storage on the device that a page is opened on (`@scholion/vault/device-check`),
// for the page /dev/storage, which no build for the public contains. Nothing here may import a test
// runner.
import type { Same, StorageCheck, StorageUnderTest } from './contract.ts';
import { STORAGE_CHECKS } from './contract.ts';
import {
  createOpfsStorage,
  OPFS_CHECKS,
  openFolder,
  type OpfsUnderTest,
  removeFolder,
  type StartOpfsWorker,
} from './opfs-storage.ts';

export type { StartOpfsWorker };

export interface CheckResult {
  readonly name: string;
  /** What went wrong, if anything did. */
  readonly problem?: string;
  readonly milliseconds: number;
}

/** Every check of the browser's own storage. */
export const DEVICE_CHECKS: readonly StorageCheck<OpfsUnderTest>[] = [
  ...STORAGE_CHECKS,
  ...OPFS_CHECKS,
];

/** Longer than the slowest one waits for a browser to give a file free. */
const LIMIT = 30_000;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Whether two plain values are equal: a key with `undefined` counts as none. */
export function isSame(actual: unknown, expected: unknown): boolean {
  if (!isObject(actual) || !isObject(expected)) return Object.is(actual, expected);
  if (Object.getPrototypeOf(actual) !== Object.getPrototypeOf(expected)) return false;
  if (Array.isArray(actual) && actual.length !== expected['length']) return false;
  return Object.keys({ ...actual, ...expected }).every((key) => isSame(actual[key], expected[key]));
}

const show = (value: unknown): string => {
  const text = value instanceof Uint8Array ? `[${value.join()}]` : JSON.stringify(value);
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
};

const same: Same = (actual, expected) => {
  if (!isSame(actual, expected)) {
    throw new Error(`got ${show(actual)} instead of ${show(expected)}`);
  }
};

/** Runs one check on a storage of its own, which it removes. */
export async function runCheck<Storage extends StorageUnderTest>(
  check: StorageCheck<Storage>,
  storage: Storage,
  limit = LIMIT,
): Promise<CheckResult> {
  const start = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let problem: string | undefined;
  const attempt = async (work: () => Promise<void> | undefined): Promise<void> => {
    try {
      await work();
    } catch (error) {
      problem ??= error instanceof Error ? error.message : String(error);
    }
  };
  await attempt(() =>
    Promise.race([
      check.run(storage, same),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`not over after ${String(limit / 1000)} s`));
        }, limit);
      }),
    ]),
  );
  clearTimeout(timer);
  await attempt(() => storage.dispose?.());
  return {
    name: check.name,
    milliseconds: Math.round(performance.now() - start),
    ...(problem !== undefined && { problem }),
  };
}

const newFolder = (): string => `check-${crypto.randomUUID()}`;
const OLD_FOLDER = /^check-[\da-f-]{36}$/;

/** Whether the browser has what the checks themselves need; the app needs less. */
export const canCheckDevice = (): boolean => 'createWritable' in FileSystemFileHandle.prototype;

/**
 * Gives the device to one run at a time, whatever window it is in, and first removes the folders of
 * a run whose page was closed in the middle.
 */
export const takeDevice = <Value>(run: () => Promise<Value>): Promise<Value> =>
  navigator.locks.request('scholion-device-check', async () => {
    const names: string[] = [];
    for await (const name of (await navigator.storage.getDirectory()).keys()) names.push(name);
    for (const name of names) {
      // What cannot be removed now goes next time.
      if (OLD_FOLDER.test(name)) await removeFolder(name).catch(() => undefined);
    }
    return run();
  });

/** Runs one check on the browser's own storage. */
export const runDeviceCheck = (
  check: StorageCheck<OpfsUnderTest>,
  start: StartOpfsWorker,
): Promise<CheckResult> => runCheck(check, createOpfsStorage(newFolder(), start));

export interface NameRules {
  /** Whether "a" and "A" are two files. */
  readonly tellsCase: boolean;
  /** Whether "é" as one character and as two are two files. */
  readonly tellsNormalization: boolean;
}

/** Which names the storage tells apart: the file systems of some devices take them for the same. */
export async function findNameRules(): Promise<NameRules> {
  const folderName = newFolder();
  const folder = await openFolder(folderName);
  const count = async (names: readonly string[]): Promise<number> => {
    const parent = await folder.getDirectoryHandle(String(names.length) + names.join(''), {
      create: true,
    });
    for (const each of names) await parent.getFileHandle(each, { create: true });
    const found: string[] = [];
    for await (const name of parent.keys()) found.push(name);
    return found.length;
  };
  try {
    return {
      tellsCase: (await count(['a', 'A'])) === 2,
      tellsNormalization: (await count(['\u00E9', 'e\u0301'])) === 2,
    };
  } finally {
    await removeFolder(folderName);
  }
}
