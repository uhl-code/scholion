// The four Argon2id builds in real workers of each engine.
import { describe, expect, it } from 'vitest';
import { benchmarkArgon2id } from './benchmark.ts';
// Only the worker needs this file; imported here, Vite finds the builds before the tests start
// instead of reloading the page in the middle of one.
import './builds.ts';
import { deriveInWorker } from './derive.ts';
import { RFC_9106, UNLOCK } from './vectors.ts';
import labIndexHtml from '../../index.html?raw';

describe('the Argon2id builds', () => {
  it('M00-09a derive the known keys in a worker, with the memory of an unlock', async () => {
    // One pass over the unlock's 64 MiB is enough here; its tag comes from OpenSSL as well.
    const unlock = {
      ...UNLOCK,
      input: { ...UNLOCK.input, passes: 1 },
      tag: 'ddb47644b1c7fcedcde4bf9220a884f033e8635be9329cf1c4ee3ad7941e3a62',
    };
    const { builds } = await benchmarkArgon2id({ runs: 1, unlock }, { derive: deriveInWorker });
    expect(builds.map(({ build, rfc9106, error }) => [build, rfc9106, error])).toEqual([
      ['hash-wasm', null, null],
      ['argon2id', true, null],
      ['@phi-ag/argon2', null, null],
      ['@noble/hashes', true, null],
    ]);
    for (const { total, load, derive } of builds) {
      expect(derive?.minMs).toBeGreaterThan(0);
      expect(total?.minMs).toBeGreaterThanOrEqual((load?.minMs ?? 0) + (derive?.minMs ?? 0) - 1);
    }
  }, 60_000);

  it('M00-09a a failure in the worker reaches the page', async () => {
    await expect(deriveInWorker({ build: 'hash-wasm', input: RFC_9106.input })).rejects.toThrow(
      'hash-wasm takes no secret with associated data',
    );
  });

  it('M00-09a the page is linked from the start page', () => {
    const page = new DOMParser().parseFromString(labIndexHtml, 'text/html');
    const links = [...page.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toContain('/argon2id/');
  });
});
