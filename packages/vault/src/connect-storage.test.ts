import { describe, expect, it, vi } from 'vitest';
import { connectStorage, type StorageWorker } from './connect-storage.ts';
import { createMemoryFS, type MemoryFile } from './memory.ts';
import { serveStorage, type StorageWorkerScope } from './serve-storage.ts';
import type { VaultFS } from './storage.ts';
import type { Answer, Question } from './storage-protocol.ts';
import { bytesOf } from './testing/contract.ts';

const LOST = { ok: false, error: { code: 'failed' } };

/** A worker without a thread of its own: what is sent arrives as a copy, or is moved. */
function startWorker(fs: VaultFS) {
  const listeners = new Map<string, (event: never) => void>();
  const asked: { readonly question: Question; readonly moved: number }[] = [];
  const answered: { readonly answer: Answer; readonly moved: number }[] = [];
  let answer: (event: MessageEvent<Question>) => void = () => undefined;
  let ended = 0;
  const scope: StorageWorkerScope = {
    addEventListener: (_, listener) => {
      answer = listener;
    },
    postMessage(message, transfer) {
      const data = structuredClone(message, { transfer });
      answered.push({ answer: data, moved: transfer.length });
      listeners.get('message')?.({ data } as never);
    },
  };
  const worker: StorageWorker = {
    postMessage(message, transfer) {
      const question = structuredClone(message, { transfer });
      asked.push({ question, moved: transfer.length });
      answer({ data: question } as MessageEvent<Question>);
    },
    addEventListener: (type: string, listener: (event: never) => void) => {
      listeners.set(type, listener);
    },
    terminate: () => {
      ended += 1;
    },
  };
  serveStorage(scope, fs);
  return {
    fs: connectStorage(worker),
    asked,
    answered,
    fail: (type: 'error' | 'messageerror') => listeners.get(type)?.({} as never),
    timesEnded: () => ended,
  };
}

/** Never answers. */
const silent = (): VaultFS => {
  const never = (): Promise<never> => new Promise(() => undefined);
  return {
    kind: 'memory',
    read: never,
    write: never,
    list: never,
    remove: never,
    rename: never,
    tidy: never,
    persistence: never,
  };
};

/** One call of each method that can fail. */
const calls = (fs: VaultFS) => [
  fs.read('a', 1),
  fs.write('a', bytesOf(1), 'create'),
  fs.list(''),
  fs.remove('a'),
  fs.rename('a', 'b'),
  fs.tidy('', 0),
];

describe('the storage worker, seen from the page', () => {
  it('STO-02 answers every call as its adapter does', async () => {
    const files = new Map<string, MemoryFile>();
    const { fs } = startWorker(createMemoryFS({ files, now: () => 5 }));
    const done = { ok: true, value: undefined };
    expect(await fs.write('a/1', bytesOf(10), 'create')).toEqual(done);
    expect(await fs.write('a/1', bytesOf(10), 'create')).toMatchObject({
      error: { code: 'exists' },
    });
    expect(await fs.rename('a/1', 'a/2')).toEqual(done);
    expect(await fs.read('a/2', 10)).toEqual({ ok: true, value: bytesOf(10) });
    expect(await fs.read('a/2', 9)).toEqual({ ok: false, error: { code: 'too-large', bytes: 10 } });
    expect(await fs.list('a')).toEqual({
      ok: true,
      value: [{ kind: 'file', name: '2', bytes: 10, modified: 5 }],
    });
    files.set('a/.scholion-0.tmp', { bytes: bytesOf(1), modified: 4 });
    expect(await fs.tidy('a', 5)).toEqual(done);
    expect(await fs.remove('a/2')).toEqual(done);
    expect([...files]).toEqual([]);
    expect(await fs.persistence()).toBe('best-effort');
  });

  it('STO-02 gives each of several calls its own answer', async () => {
    const goOn: (() => void)[] = [];
    const { fs } = startWorker({
      ...silent(),
      read: (_, maxBytes) =>
        new Promise((resolve) => {
          goOn.push(() => {
            resolve({ ok: true, value: Uint8Array.of(maxBytes) });
          });
        }),
    });
    const reads = Promise.all([1, 2, 3].map((maxBytes) => fs.read('a', maxBytes)));
    await vi.waitFor(() => {
      expect(goOn).toHaveLength(3);
    });
    for (const answer of goOn.toReversed()) answer();
    expect(await reads).toEqual(
      [1, 2, 3].map((byte) => ({ ok: true, value: Uint8Array.of(byte) })),
    );
  });

  it('STO-02 leaves the caller their bytes, and sends no more than these', async () => {
    const { fs, asked, answered } = startWorker(createMemoryFS());
    const whole = bytesOf(1_000);
    await fs.write('a', whole.subarray(10, 20), 'create');
    expect(whole).toEqual(bytesOf(1_000));
    const [, data] = asked[0]?.question.args ?? [];
    expect((data as Uint8Array).buffer.byteLength).toBe(10);
    expect(asked[0]?.moved).toBe(1);

    expect(await fs.read('a', 10)).toEqual({ ok: true, value: whole.subarray(10, 20) });
    expect(answered.map(({ moved }) => moved)).toEqual([0, 1]);
  });

  it.each(['error', 'messageerror', 'close'] as const)(
    'STO-02 every call fails once the worker is lost (%s), those that wait too',
    async (how) => {
      const { fs, fail, asked, timesEnded } = startWorker(silent());
      const waiting = [...calls(fs), fs.persistence()];
      if (how === 'close') fs.close();
      else fail(how);
      expect(timesEnded()).toBe(1);
      expect(await Promise.all(waiting)).toEqual([LOST, LOST, LOST, LOST, LOST, LOST, 'unknown']);
      expect(await Promise.all(calls(fs))).toEqual([LOST, LOST, LOST, LOST, LOST, LOST]);
      expect(await fs.persistence()).toBe('unknown');
      expect(asked).toHaveLength(7);
    },
  );

  it('STO-02 a bug in the worker is an exception on the page', async () => {
    const { fs } = startWorker({
      ...silent(),
      list: () => {
        throw new RangeError('broken');
      },
    });
    await expect(fs.list('')).rejects.toThrow('storage worker: RangeError: broken');
  });
});
