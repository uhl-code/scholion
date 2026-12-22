import { describe, expect, it } from 'vitest';
import { argon2idTable, benchmarkArgon2id, settingsFrom } from './benchmark.ts';
import type { DeriveInWorker } from './derive.ts';
import type { BuildName, Request } from './protocol.ts';
import { RFC_9106, SMALL_VECTORS, UNLOCK } from './vectors.ts';

const tagOf = ({ input }: Request): string =>
  [RFC_9106, ...SMALL_VECTORS, UNLOCK].find((vector) => vector.input === input)?.tag ?? '';

/** A worker that answers with the right tag; each unlock takes 10 ms longer than the one before. */
function worker(change?: (request: Request, unlocks: number) => string | undefined): {
  derive: DeriveInWorker;
  requests: Request[];
} {
  const requests: Request[] = [];
  const derive: DeriveInWorker = async (request) => {
    requests.push(request);
    const unlocks = requests.filter(
      ({ build, input }) => build === request.build && input === UNLOCK.input,
    ).length;
    const tag = await Promise.resolve(change?.(request, unlocks) ?? tagOf(request));
    const deriveMs = 100 + unlocks * 10;
    return { tag, loadMs: 5, deriveMs, totalMs: deriveMs + 20 };
  };
  return { derive, requests };
}

const run = (derive: DeriveInWorker): ReturnType<typeof benchmarkArgon2id> =>
  benchmarkArgon2id({ runs: 3, unlock: UNLOCK }, { derive });

describe('the Argon2id comparison', () => {
  it('M00-09a checks the known answers first, then measures round by round', async () => {
    const { derive, requests } = worker();
    const { builds, ...settings } = await run(derive);

    expect(settings).toEqual({ memoryKiB: 65_536, passes: 3, lanes: 1, runs: 3 });
    expect(builds.map(({ build, rfc9106, error }) => [build, rfc9106, error])).toEqual([
      ['hash-wasm', null, null],
      ['argon2id', true, null],
      ['@phi-ag/argon2', null, null],
      ['@noble/hashes', true, null],
    ]);
    for (const { total, load, derive: derived } of builds) {
      expect(total).toMatchObject({ runs: 3, medianMs: 140, maxMs: 150 });
      expect(load).toMatchObject({ medianMs: 5 });
      expect(derived).toMatchObject({ medianMs: 120 });
    }
    const firstUnlock = requests.findIndex(({ input }) => input === UNLOCK.input);
    expect(requests.slice(0, firstUnlock)).toHaveLength(4 * SMALL_VECTORS.length + 2);
    expect(requests.slice(firstUnlock, firstUnlock + 4).map(({ build }) => build)).toEqual([
      'hash-wasm',
      'argon2id',
      '@phi-ag/argon2',
      '@noble/hashes',
    ]);
  });

  it('M00-09a a wrong key or a failing worker ends that build and leaves the others', async () => {
    const wrong: BuildName = 'hash-wasm';
    const { derive } = worker(({ build, input }, unlocks) => {
      if (build === wrong && input === UNLOCK.input) return '00';
      if (build === '@phi-ag/argon2' && unlocks === 2) throw new RangeError('out of memory');
      if (build === '@noble/hashes' && input === RFC_9106.input) return 'ff';
      return undefined;
    });
    const results = await run(derive);
    expect(
      results.builds.map(({ build, rfc9106, total, error }) => [
        build,
        rfc9106,
        total?.runs,
        error,
      ]),
    ).toEqual([
      ['hash-wasm', null, undefined, `Error: wrong tag for "${UNLOCK.name}": 00`],
      ['argon2id', true, 3, null],
      ['@phi-ag/argon2', null, undefined, 'RangeError: out of memory'],
      ['@noble/hashes', false, undefined, `Error: wrong tag for "${RFC_9106.name}": ff`],
    ]);
    expect(argon2idTable(results)).toEqual({
      caption: 'Argon2id with 64 MiB, 3 passes, 1 lane; 3 runs, median times in ms',
      head: ['Build', 'Unlock', 'Slowest', 'Load', 'Derive', 'RFC 9106', 'Keys'],
      rows: [
        [
          'hash-wasm',
          '–',
          '–',
          '–',
          '–',
          'not possible',
          `Error: wrong tag for "${UNLOCK.name}": 00`,
        ],
        ['argon2id', '140', '150', '5', '120', 'yes', 'correct'],
        ['@phi-ag/argon2', '–', '–', '–', '–', 'not possible', 'RangeError: out of memory'],
        ['@noble/hashes', '–', '–', '–', '–', 'no', `Error: wrong tag for "${RFC_9106.name}": ff`],
      ],
    });
  });

  it('M00-09a the address can ask for one run and for nothing else', () => {
    expect(settingsFrom('?runs=1')).toEqual({ runs: 1, unlock: UNLOCK });
    for (const search of ['', '?runs=1e9', '?runs=0', '?runs=x']) {
      expect(settingsFrom(search)).toEqual({ runs: 5, unlock: UNLOCK });
    }
  });

  it('M00-09a refuses settings without runs', async () => {
    const { derive } = worker();
    for (const runs of [0, Number.NaN]) {
      await expect(benchmarkArgon2id({ runs, unlock: UNLOCK }, { derive })).rejects.toThrow(
        RangeError,
      );
    }
  });
});
