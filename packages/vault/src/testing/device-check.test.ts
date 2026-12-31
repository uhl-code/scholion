// What the page /dev/storage runs its checks with, and that the checks notice what is wrong.
import { describe, expect, it, vi } from 'vitest';
import { createMemoryFS, type MemoryFile } from '../memory.ts';
import type { VaultFS } from '../storage.ts';
import { STORAGE_CHECKS, type StorageCheck, type StorageUnderTest } from './contract.ts';
import { isSame, runCheck } from './device-check.ts';

/** A storage in memory whose adapters are changed before a check gets them. */
function memoryStorage(change: (fs: VaultFS) => VaultFS = (fs) => fs) {
  const files = new Map<string, MemoryFile>();
  const dispose = vi.fn(() => Promise.resolve());
  return {
    open: () => Promise.resolve(change(createMemoryFS({ files }))),
    interruptWrite: () => Promise.resolve(),
    plant: () => Promise.resolve(),
    filesOnDevice: () => Promise.resolve([...files.keys()]),
    dispose,
  } satisfies StorageUnderTest;
}

const checkCalled = (part: string): StorageCheck => {
  const check = STORAGE_CHECKS.find(({ name }) => name.includes(part));
  if (check === undefined) throw new Error(`no check is called ${part}`);
  return check;
};

describe('the check of a device', () => {
  it('STO-02 says of a promise that is kept only how long it took', async () => {
    const storage = memoryStorage();
    expect(await runCheck(checkCalled('replaces a file as a whole'), storage)).toEqual({
      name: 'STO-02 replaces a file as a whole',
      milliseconds: expect.any(Number) as unknown,
    });
    expect(storage.dispose).toHaveBeenCalledOnce();
  });

  it.each<[broken: string, part: string, problem: string, (fs: VaultFS) => VaultFS]>([
    [
      'cuts a file off',
      'returns the 200000 bytes',
      'got [0,31,62',
      (fs) => ({ ...fs, write: (path, data, mode) => fs.write(path, data.slice(0, 9), mode) }),
    ],
    [
      'puts a file over another',
      'only one creates the file',
      'got ["done","done"] instead of ["done","exists"]',
      (fs) => ({ ...fs, write: (path, data) => fs.write(path, data, 'replace') }),
    ],
    [
      'throws',
      'removes one file',
      'the device is gone',
      (fs) => ({ ...fs, remove: () => Promise.reject(new Error('the device is gone')) }),
    ],
  ])('STO-02 says what is wrong with a storage that %s', async (_, part, problem, change) => {
    const storage = memoryStorage(change);
    const result = await runCheck(checkCalled(part), storage);
    expect(result.problem).toContain(problem);
    expect(result.problem?.length).toBeLessThan(500);
    expect(storage.dispose).toHaveBeenCalledOnce();
  });

  it('STO-02 does not wait for ever for a storage that says nothing', async () => {
    const storage = memoryStorage((fs) => ({ ...fs, list: () => new Promise(() => undefined) }));
    const result = await runCheck(checkCalled('finds nothing in a folder'), storage, 20);
    expect(result.problem).toBe('not over after 0.02 s');
    expect(storage.dispose).toHaveBeenCalledOnce();
  });

  it('STO-02 says so if a storage cannot be removed', async () => {
    const storage = {
      ...memoryStorage(),
      dispose: () => Promise.reject(new Error('still in use')),
    };
    const result = await runCheck(checkCalled('finds nothing in a folder'), storage);
    expect(result.problem).toBe('still in use');
  });

  it.each([
    [1, 1],
    [Number.NaN, Number.NaN],
    [
      { ok: true, value: undefined },
      { ok: true, value: undefined },
    ],
    [{ ok: true }, { ok: true, value: undefined }],
    [Uint8Array.of(1, 2), Uint8Array.of(1, 2)],
    [[{ a: [1] }], [{ a: [1] }]],
  ])('takes %j and %j for the same', (one, other) => {
    expect(isSame(one, other)).toBe(true);
    expect(isSame(other, one)).toBe(true);
  });

  it.each([
    [1, '1'],
    [undefined, null],
    [{}, null],
    [{ ok: true }, { ok: false }],
    [{ a: 1 }, { b: 1 }],
    [Uint8Array.of(1, 2), Uint8Array.of(1)],
    [Uint8Array.of(1), [1]],
    [[], {}],
    [[undefined], []],
    [
      [1, 2],
      [2, 1],
    ],
  ])('tells %j from %j', (one, other) => {
    expect(isSame(one, other)).toBe(false);
    expect(isSame(other, one)).toBe(false);
  });
});
