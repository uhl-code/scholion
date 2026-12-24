import { describe, expect, it } from 'vitest';
import { benchmarkUnlock, settingsFrom, UNLOCK_DEFAULTS, unlockTable } from './benchmark.ts';
import type { Ask, Question } from './protocol.ts';

/** A storage worker whose n-th answer takes n times 10 ms; `fails` picks what goes wrong. */
function worker(fails: (question: Question) => boolean = () => false): {
  readonly ask: Ask;
  readonly questions: Question[];
} {
  const questions: Question[] = [];
  const ask = (question: Question): Promise<unknown> => {
    questions.push(question);
    if (fails(question)) return Promise.reject(new Error('out of memory'));
    const same = questions.filter((other) => JSON.stringify(other) === JSON.stringify(question));
    if (question.kind === 'seal') return Promise.resolve({ eachMs: [1, 2, 3] });
    return Promise.resolve({ totalMs: same.length * 10, deriveMs: same.length });
  };
  return { ask: ask as Ask, questions };
}

const SETTINGS = { runs: 3, files: 4 };

describe('the unlock benchmark', () => {
  it('M00-09h measures every step round by round, then encrypts files', async () => {
    const { ask, questions } = worker();
    const results = await benchmarkUnlock(SETTINGS, { ask });
    const round = [
      { kind: 'unlock', passes: 3 },
      { kind: 'unlock', passes: 10 },
      { kind: 'derive', memoryKiB: 65_536, passes: 10 },
      { kind: 'derive', memoryKiB: 131_072, passes: 5 },
    ];
    expect(questions).toEqual([
      ...round,
      ...round,
      ...round,
      { kind: 'seal', bytes: 2_100, files: 4 },
      { kind: 'seal', bytes: 65_000, files: 4 },
    ]);
    for (const { total, error } of [...results.unlocks, ...results.derivations]) {
      expect(error).toBeNull();
      expect(total).toMatchObject({ runs: 3, medianMs: 20, maxMs: 30 });
    }
    expect(results.derivations[1]?.derive).toMatchObject({ medianMs: 2 });
    expect(unlockTable(results)).toEqual({
      caption: '3 runs, 4 files of each size; times in ms',
      head: ['Step', 'Median', 'Slowest', 'Limit'],
      rows: [
        ['Unlock, 64 MiB, 3 passes', '20', '30', '1,500'],
        ['Unlock, 64 MiB, 10 passes', '20', '30', '1,500'],
        ['Argon2id alone, 64 MiB, 10 passes', '20', '30', '1,500'],
        ['Argon2id alone, 128 MiB, 5 passes', '20', '30', '1,500'],
        ['Encrypt 2.1 KB', '2.00', '3.00', '2'],
        ['Encrypt 65 KB', '2.00', '3.00', '2'],
      ],
    });
  });

  it('M00-09h a device without 128 MiB to spare still measures the rest', async () => {
    const { ask, questions } = worker(
      (question) => question.kind === 'derive' && question.memoryKiB === 131_072,
    );
    const results = await benchmarkUnlock(SETTINGS, { ask });
    expect(results.derivations.map(({ error }) => error)).toEqual([null, 'Error: out of memory']);
    expect(results.unlocks.map(({ total }) => total?.runs)).toEqual([3, 3]);
    expect(questions.filter(({ kind }) => kind === 'derive')).toHaveLength(4);
    expect(unlockTable(results).rows[3]).toEqual([
      'Argon2id alone, 128 MiB, 5 passes',
      '–',
      '–',
      'Error: out of memory',
    ]);
  });

  it('M00-09h a link can only ask for one run', () => {
    expect(settingsFrom('?runs=1')).toEqual({ runs: 1, files: 20 });
    expect(settingsFrom('?runs=100000')).toBe(UNLOCK_DEFAULTS);
    expect(settingsFrom('')).toBe(UNLOCK_DEFAULTS);
  });
});
