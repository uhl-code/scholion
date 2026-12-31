import { expect, it } from 'vitest';
import { createMemoryFS, type MemoryFile } from './memory.ts';
import type { StorageError } from './storage.ts';
import { bytesOf, type StorageUnderTest } from './testing/contract.ts';
import { describeStorage } from './testing/describe-storage.ts';
import { createFaults } from './testing/faults.ts';

describeStorage('Memory', () => {
  const files = new Map<string, MemoryFile>();
  const storage: StorageUnderTest = {
    open: () => Promise.resolve(createMemoryFS({ files })),
    async interruptWrite(path, data, arrived) {
      const faults = createFaults();
      if (arrived === data.length) faults.stopBeforeInPlace();
      else faults.stopAfter(arrived);
      const left = createMemoryFS({ files, device: faults.device });
      expect(await left.write(path, data, 'replace')).toEqual({
        ok: false,
        error: { code: 'failed' },
      });
    },
    plant(name, data) {
      files.set(name, { bytes: new Uint8Array(data), modified: 0 });
      return Promise.resolve();
    },
    filesOnDevice: () => Promise.resolve([...files.keys()]),
  };
  return Promise.resolve(storage);
});

it.each<StorageError>([{ code: 'full' }, { code: 'denied' }, { code: 'failed' }])(
  'STO-02 a write that fails ($code) changes nothing and leaves nothing behind',
  async (error) => {
    const files = new Map<string, MemoryFile>();
    const faults = createFaults();
    const fs = createMemoryFS({ files, now: () => 0, device: faults.device });
    await fs.write('a/1', bytesOf(10), 'replace');
    faults.fail('write', error, 500);
    expect(await fs.write('a/1', bytesOf(1_000), 'replace')).toEqual({ ok: false, error });
    faults.fail('rename', error);
    expect(await fs.write('a/2', bytesOf(1_000), 'replace')).toEqual({ ok: false, error });
    expect([...files]).toEqual([['a/1', { bytes: bytesOf(10), modified: 0 }]]);
    expect((await fs.write('a/2', bytesOf(1), 'replace')).ok).toBe(true);
  },
);

it.each(['read', 'list', 'remove', 'rename'] as const)(
  'STO-02 a %s that fails says why and changes nothing',
  async (step) => {
    const faults = createFaults();
    const fs = createMemoryFS({ device: faults.device });
    await fs.write('a', bytesOf(10), 'replace');
    const calls = {
      read: () => fs.read('a', 10),
      list: () => fs.list(''),
      remove: () => fs.remove('a'),
      rename: () => fs.rename('a', 'b'),
    };
    faults.fail(step, { code: 'denied' });
    expect(await calls[step]()).toEqual({ ok: false, error: { code: 'denied' } });
    expect(await fs.read('a', 10)).toEqual({ ok: true, value: bytesOf(10) });
  },
);

it('STO-02 nobody sees a slow write before it has finished', async () => {
  const faults = createFaults();
  const fs = createMemoryFS({ device: faults.device });
  await fs.write('a', bytesOf(10), 'replace');
  for (const step of ['write', 'rename'] as const) {
    const goOn = faults.hold(step);
    const slow = fs.write('a', bytesOf(20, 1), 'replace');
    expect(await fs.read('a', 100)).toEqual({ ok: true, value: bytesOf(10) });
    expect(await fs.list('')).toMatchObject({ value: [{ name: 'a', bytes: 10 }] });
    goOn();
    expect((await slow).ok).toBe(true);
    expect(await fs.read('a', 100)).toEqual({ ok: true, value: bytesOf(20, 1) });
    await fs.write('a', bytesOf(10), 'replace');
  }
});

it('STO-02 a slow write does not turn a new folder into a file', async () => {
  const faults = createFaults();
  const fs = createMemoryFS({ device: faults.device });
  const goOn = faults.hold('write');
  const slow = fs.write('a', bytesOf(1), 'replace');
  await fs.write('a/b', bytesOf(2), 'replace');
  goOn();
  expect(await slow).toEqual({ ok: false, error: { code: 'wrong-kind' } });
  expect(await fs.read('a/b', 10)).toEqual({ ok: true, value: bytesOf(2) });
});

it('STO-02 a write that someone tidies away fails and leaves the other files alone', async () => {
  const files = new Map<string, MemoryFile>();
  const faults = createFaults();
  const fs = createMemoryFS({ files, device: faults.device });
  await fs.write('a/1', bytesOf(10), 'replace');
  for (const step of ['write', 'rename'] as const) {
    const goOn = faults.hold(step);
    const slow = fs.write('a/1', bytesOf(20), 'replace');
    // Until the slow one has reached the step.
    await fs.list('');
    await fs.tidy('', Number.POSITIVE_INFINITY);
    const goOnToo = faults.hold(step);
    const next = fs.write('a/2', bytesOf(30), 'replace');
    goOn();
    expect(await slow).toEqual({ ok: false, error: { code: 'failed' } });
    goOnToo();
    expect(await next).toEqual({ ok: true, value: undefined });
    expect([...files.keys()]).toEqual(['a/1', 'a/2']);
    expect(await fs.read('a/1', 100)).toEqual({ ok: true, value: bytesOf(10) });
  }
});

it('STO-02 an app that is gone changes nothing any more', async () => {
  const files = new Map<string, MemoryFile>();
  const faults = createFaults();
  const fs = createMemoryFS({ files, device: faults.device });
  await fs.write('a', bytesOf(1), 'replace');
  faults.stopAfter(5);
  await fs.write('b', bytesOf(10), 'replace');
  const before = [...files];
  const failed = { ok: false, error: { code: 'failed' } };
  expect(await fs.write('c', bytesOf(1), 'replace')).toEqual(failed);
  expect(await fs.remove('a')).toEqual(failed);
  expect(await fs.rename('a', 'c')).toEqual(failed);
  expect(await fs.tidy('', Number.POSITIVE_INFINITY)).toEqual(failed);
  expect(await fs.read('a', 10)).toEqual(failed);
  expect(await fs.list('')).toEqual(failed);
  expect([...files]).toEqual(before);
});
