// STO-01: where the app stores, what the browser says about it, and a page without HTTPS.
import { createMemoryFS } from '@scholion/vault';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AppStorage, askToKeep, openStorage, storageStatus } from './storage.ts';

const started = vi.fn();
class FakeWorker extends EventTarget {
  constructor(address: string, options: WorkerOptions) {
    super();
    started(address, options);
  }
  readonly postMessage = vi.fn();
  readonly terminate = vi.fn();
}

const manager = {
  estimate: vi.fn<() => Promise<StorageEstimate>>(),
  persist: vi.fn<() => Promise<boolean>>(),
  getDirectory: vi.fn<() => Promise<unknown>>(),
};

beforeEach(() => {
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('navigator', { storage: manager });
  manager.getDirectory.mockResolvedValue({});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const inBrowser = (persistence: 'persistent' | 'best-effort'): AppStorage => ({
  place: 'browser',
  fs: { ...createMemoryFS(), persistence: () => Promise.resolve(persistence) },
});

describe('the storage of the app', () => {
  it('STO-01 is the private file system of the browser, in a worker', async () => {
    const { place, fs } = await openStorage();
    expect([place, fs.kind]).toEqual(['browser', 'opfs']);
    expect(started).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('storage-worker'), {
      type: 'module',
    });
  });

  it('STO-01 is the memory of the page if that did not come over HTTPS', async () => {
    vi.stubGlobal('isSecureContext', false);
    vi.stubGlobal('navigator', {});
    const storage = await openStorage();
    expect(storage).toMatchObject({ place: 'memory', reason: 'no-https', fs: { kind: 'memory' } });
    expect(started).not.toHaveBeenCalled();
    expect(await storageStatus(storage)).toEqual({ place: 'memory', persistence: 'best-effort' });
    expect((await storage.fs.write('a', Uint8Array.of(1), 'create')).ok).toBe(true);
    expect(await storage.fs.read('a', 1)).toEqual({ ok: true, value: Uint8Array.of(1) });
  });

  it('STO-01 is the memory of the page if the browser refuses, as Safari in a private window', async () => {
    manager.getDirectory.mockRejectedValue(
      new DOMException('for an unknown reason', 'UnknownError'),
    );
    expect(await openStorage()).toMatchObject({
      place: 'memory',
      reason: 'refused',
      fs: { kind: 'memory' },
    });
    expect(started).not.toHaveBeenCalled();
  });

  it.each(['persistent', 'best-effort'] as const)(
    'STO-01 says that it is %s, and how much space it takes and has',
    async (persistence) => {
      manager.estimate.mockResolvedValue({ usage: 1_000, quota: 5_000 });
      expect(await storageStatus(inBrowser(persistence))).toEqual({
        place: 'browser',
        persistence,
        usage: 1_000,
        quota: 5_000,
      });
    },
  );

  it('STO-01 a browser that does not tell the space is no failure', async () => {
    manager.estimate.mockRejectedValue(new DOMException('private window', 'SecurityError'));
    expect(await storageStatus(inBrowser('best-effort'))).toEqual({
      place: 'browser',
      persistence: 'best-effort',
    });
  });

  it('STO-01 asks the browser to keep it, and takes a failure for a no', async () => {
    manager.persist.mockResolvedValueOnce(true);
    expect(await askToKeep()).toBe(true);
    manager.persist.mockResolvedValueOnce(false);
    expect(await askToKeep()).toBe(false);
    manager.persist.mockRejectedValueOnce(new TypeError('not allowed here'));
    expect(await askToKeep()).toBe(false);
  });
});
