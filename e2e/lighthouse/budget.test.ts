import { readFileSync } from 'node:fs';
import { Launcher } from 'chrome-launcher';
import { describe, expect, it } from 'vitest';
import {
  BUDGET_ROW,
  CATEGORIES,
  chromeFlags,
  formatVerdict,
  judge,
  keepsSandbox,
  lighthouseOptions,
  readLighthouseBudget,
  readRun,
  type RunOutcome,
  type Scores,
} from './budget.ts';

const QUALITY = readFileSync(new URL('../../docs/tech/quality.md', import.meta.url), 'utf8');
const BUDGET = readLighthouseBudget(QUALITY);
const URL_UNDER_TEST = 'https://scholion-beta.example.workers.dev/';

/** A Lighthouse result with the given category scores (0–1), as the run reads it. */
function lhr(
  scores: Partial<Record<string, number | null>>,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    requestedUrl: URL_UNDER_TEST,
    finalDisplayedUrl: URL_UNDER_TEST,
    runWarnings: [],
    categories: Object.fromEntries(
      Object.entries(scores).map(([id, score]) => [id, { id, title: id, score }]),
    ),
    ...extra,
  };
}

const scored = (scores: Scores): RunOutcome => ({ kind: 'scored', scores, warnings: [] });
const run = (performance: number, accessibility = 100, bestPractices = 100): RunOutcome =>
  scored({ performance, accessibility, 'best-practices': bestPractices });

describe('the Lighthouse budget', () => {
  it('M00-15d comes from the budget table of quality.md: 95 / 100 / 100', () => {
    expect(BUDGET).toEqual({ performance: 95, accessibility: 100, 'best-practices': 100 });
  });

  it('M00-15d refuses a budget row that is missing, repeated or written otherwise', () => {
    const row = (cell: string): string => `| ${BUDGET_ROW} | ${cell} | Lighthouse |`;
    expect(() => readLighthouseBudget('| Metric | Budget |')).toThrow(/expected one/);
    expect(() =>
      readLighthouseBudget([row('≥ 95 / 100 / 100'), row('≥ 90 / 100 / 100')].join('\n')),
    ).toThrow(/expected one/);
    for (const cell of ['≥ 95 / 100', '95 / 100 / 100', '≥ 95 / 100 / 101', '≥ 9.5 / 100 / 100']) {
      expect(() => readLighthouseBudget(row(cell)), cell).toThrow(/quality\.md|100/);
    }
  });
});

describe('reading one run', () => {
  it('M00-15d gives the points as the report shows them', () => {
    const outcome = readRun(
      lhr({ performance: 0.945, accessibility: 1, 'best-practices': 0.96, seo: 0.5 }),
      URL_UNDER_TEST,
    );
    expect(outcome).toEqual({
      kind: 'scored',
      scores: { performance: 95, accessibility: 100, 'best-practices': 96 },
      warnings: [],
    });
  });

  it('M00-15d a run that could not load the page, ended elsewhere or lacks a score fails', () => {
    const all = { performance: 1, accessibility: 1, 'best-practices': 1 };
    const failures: [string, unknown][] = [
      ['not a result', { lighthouseVersion: '13.7.0' }],
      [
        'runtime error',
        lhr(all, { runtimeError: { code: 'NO_FCP', message: 'The page did not paint.' } }),
      ],
      ['redirect', lhr(all, { finalDisplayedUrl: 'https://example.org/' })],
      ['missing category', lhr({ performance: 1, accessibility: 1 })],
      ['null score', lhr({ ...all, accessibility: null })],
    ];
    for (const [name, result] of failures) {
      expect(readRun(result, URL_UNDER_TEST).kind, name).toBe('failed');
    }
    expect(readRun(lhr({ ...all, 'best-practices': null }), URL_UNDER_TEST)).toEqual({
      kind: 'failed',
      reason: 'no score for best-practices',
    });
  });
});

describe('judging the runs', () => {
  it('M00-15d judges the median of the runs, not the best or the worst', () => {
    const verdict = judge([run(100), run(90), run(96)], BUDGET);
    expect(verdict).toMatchObject({ kind: 'judged', passed: true });
    expect(verdict.kind === 'judged' && verdict.categories[0]).toEqual({
      category: 'performance',
      runs: [100, 90, 96],
      median: 96,
      minimum: 95,
      passed: true,
    });
    expect(judge([run(100), run(94), run(90)], BUDGET)).toMatchObject({ passed: false });
  });

  it('M00-15d passes at the budget and fails one point below it in every category', () => {
    expect(judge([run(95), run(95), run(95)], BUDGET)).toMatchObject({ passed: true });
    for (const [index, category] of CATEGORIES.entries()) {
      const below = [95, 100, 100].map((points, i) => (i === index ? points - 1 : points));
      const outcome = run(below[0] ?? 0, below[1], below[2]);
      const verdict = judge([outcome, outcome, outcome], BUDGET);
      expect(verdict, category).toMatchObject({ kind: 'judged', passed: false });
      expect(formatVerdict(verdict, URL_UNDER_TEST), category).toMatch(
        new RegExp(`${category} .* below the budget[\\s\\S]*Below the budget of quality\\.md`),
      );
    }
  });

  it('M00-15d one failed run fails the check, and so does no run at all', () => {
    const verdict = judge(
      [run(100), { kind: 'failed', reason: 'no score for performance' }, run(100)],
      BUDGET,
    );
    expect(verdict).toEqual({ kind: 'failed', reasons: ['run 2: no score for performance'] });
    expect(formatVerdict(verdict, URL_UNDER_TEST)).toMatch(/failed:\n {2}run 2: no score/);
    expect(judge([], BUDGET)).toEqual({ kind: 'failed', reasons: ['no run'] });
  });
});

describe('the browser and Lighthouse settings', () => {
  const origin = 'https://scholion-beta.example.workers.dev';
  const defaults = Launcher.defaultFlags();

  /** The features one list of switches turns off; Chrome reads only the last such switch. */
  function disabledFeatures(flags: readonly string[]): string[] {
    const switches = flags.filter((flag) => flag.startsWith('--disable-features='));
    return switches.at(-1)?.slice('--disable-features='.length).split(',') ?? [];
  }

  it('M00-15d Chrome resolves no host but the deployment’s and sends WebRTC nowhere', () => {
    const flags = chromeFlags(origin, { sandbox: true, defaults });
    expect(flags).toContain(
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE scholion-beta.example.workers.dev',
    );
    expect(flags).toContain('--force-webrtc-ip-handling-policy=disable_non_proxied_udp');
  });

  it('M00-15d Chrome keeps its sandbox unless the run says off', () => {
    expect(keepsSandbox(undefined)).toBe(true);
    expect(keepsSandbox('off')).toBe(false);
    for (const value of ['', '0', 'false', 'OFF', 'on']) {
      expect(() => keepsSandbox(value), value).toThrow(/SCHOLION_LIGHTHOUSE_SANDBOX/);
    }
    expect(chromeFlags(origin, { sandbox: true, defaults })).not.toContain('--no-sandbox');
    expect(chromeFlags(origin, { sandbox: false, defaults })).toContain('--no-sandbox');
  });

  // Regression: NO_NAVSTART in CI on 2026-12-06 (runs 47642610732 and 47647450239).
  it('M00-15d Chrome starts no spare renderer and keeps chrome-launcher’s disabled features', () => {
    const fromLauncher = disabledFeatures(defaults);
    expect(fromLauncher).toContain('Translate');
    const flags = chromeFlags(origin, { sandbox: true, defaults });
    expect(flags.filter((flag) => flag.startsWith('--disable-features='))).toHaveLength(1);
    expect(disabledFeatures([...defaults, ...flags])).toEqual([
      ...fromLauncher,
      'SpareRendererForSitePerProcess',
    ]);
    expect(disabledFeatures(chromeFlags(origin, { sandbox: true, defaults: [] }))).toEqual([
      'SpareRendererForSitePerProcess',
    ]);
  });

  it('M00-15d Lighthouse measures the budgeted categories and sends no error report', () => {
    expect(lighthouseOptions(9222)).toEqual({
      port: 9222,
      output: ['json', 'html'],
      logLevel: 'error',
      onlyCategories: ['performance', 'accessibility', 'best-practices'],
      enableErrorReporting: false,
    });
  });
});
