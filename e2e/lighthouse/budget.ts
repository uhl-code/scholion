// What the Lighthouse run of a deployment checks (docs/tech/quality.md#lighthouse): its budget,
// read from the budget table of quality.md, how each run is read, and how the runs are judged.
// Kept free of Lighthouse and the browser so that unit tests cover it; ./run.ts measures.
import { z } from 'zod';

/** The categories quality.md sets a budget for, in its order. SEO is not measured. */
export const CATEGORIES = ['performance', 'accessibility', 'best-practices'] as const;
export type Category = (typeof CATEGORIES)[number];

/** Points per category, 0–100, as Lighthouse shows them. */
export type Scores = Readonly<Record<Category, number>>;

/** The row of the budget table in docs/tech/quality.md that this run enforces. */
export const BUDGET_ROW = 'Lighthouse (performance / accessibility / best practices)';

/** How many times the page is measured; the median of each category is judged. */
export const RUNS = 3;

/** The minimum points per category, from the "≥ <n> / <n> / <n>" cell of the budget row. */
export function readLighthouseBudget(quality: string): Scores {
  const rows = quality
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('|'))
    .map((line) =>
      line
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.trim()),
    )
    .filter(([name]) => name === BUDGET_ROW);
  if (rows.length !== 1) throw new Error(`quality.md: expected one budget row "${BUDGET_ROW}"`);
  const cell = rows[0]?.[1] ?? '';
  const match = /^≥ (\d+) \/ (\d+) \/ (\d+)$/.exec(cell);
  if (match === null) {
    throw new Error(`quality.md: budget "${cell}" of "${BUDGET_ROW}" is not "≥ <n> / <n> / <n>"`);
  }
  const [, performance, accessibility, bestPractices] = match.map(Number);
  return z
    .object({
      performance: z.int().min(0).max(100),
      accessibility: z.int().min(0).max(100),
      'best-practices': z.int().min(0).max(100),
    })
    .parse({ performance, accessibility, 'best-practices': bestPractices });
}

// The parts of a Lighthouse result (LHR) that the judgement reads; Lighthouse sets `runtimeError`
// when it could not load the page, and a category's score is null when an audit in it failed.
const resultSchema = z.object({
  requestedUrl: z.string(),
  finalDisplayedUrl: z.string(),
  runtimeError: z.object({ code: z.string(), message: z.string() }).optional(),
  runWarnings: z.array(z.string()),
  categories: z.record(z.string(), z.object({ score: z.number().min(0).max(1).nullable() })),
});

export type RunOutcome =
  | { readonly kind: 'scored'; readonly scores: Scores; readonly warnings: readonly string[] }
  | { readonly kind: 'failed'; readonly reason: string };

/**
 * The points of one run on `url`, or why it counts as failed: a result that is not Lighthouse's,
 * an error while loading, another page in the end (a redirect), or a category without a score.
 */
export function readRun(lhr: unknown, url: string): RunOutcome {
  const parsed = resultSchema.safeParse(lhr);
  if (!parsed.success) return { kind: 'failed', reason: 'the result is not a Lighthouse result' };
  const result = parsed.data;
  if (result.runtimeError !== undefined) {
    const { code, message } = result.runtimeError;
    return { kind: 'failed', reason: `Lighthouse could not measure the page: ${code} ${message}` };
  }
  if (result.finalDisplayedUrl !== url) {
    return { kind: 'failed', reason: `measured ${result.finalDisplayedUrl} instead of ${url}` };
  }
  const scores: Partial<Record<Category, number>> = {};
  for (const category of CATEGORIES) {
    const score = result.categories[category]?.score;
    if (score === undefined || score === null) {
      return { kind: 'failed', reason: `no score for ${category}` };
    }
    // As the report shows it: 0.945 is 95.
    scores[category] = Math.round(score * 100);
  }
  return { kind: 'scored', scores: scores as Scores, warnings: result.runWarnings };
}

/** The middle value; of an even number of values the lower of the two in the middle. */
function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted[Math.floor((sorted.length - 1) / 2)];
  if (middle === undefined) throw new Error('median of no values');
  return middle;
}

export interface CategoryVerdict {
  readonly category: Category;
  readonly runs: readonly number[];
  readonly median: number;
  readonly minimum: number;
  readonly passed: boolean;
}

export type Verdict =
  | { readonly kind: 'judged'; readonly passed: boolean; readonly categories: CategoryVerdict[] }
  | { readonly kind: 'failed'; readonly reasons: readonly string[] };

/**
 * The median of each category against its minimum. One failed run fails the whole check: a page
 * that sometimes cannot be measured is a finding, not noise to average away.
 */
export function judge(outcomes: readonly RunOutcome[], budget: Scores): Verdict {
  const reasons = outcomes.flatMap((outcome, index) =>
    outcome.kind === 'failed' ? [`run ${String(index + 1)}: ${outcome.reason}`] : [],
  );
  const scored = outcomes.flatMap((outcome) => (outcome.kind === 'scored' ? [outcome.scores] : []));
  if (reasons.length > 0 || scored.length === 0) {
    return { kind: 'failed', reasons: reasons.length > 0 ? reasons : ['no run'] };
  }
  const categories = CATEGORIES.map((category): CategoryVerdict => {
    const runs = scored.map((scores) => scores[category]);
    const middle = median(runs);
    return {
      category,
      runs,
      median: middle,
      minimum: budget[category],
      passed: middle >= budget[category],
    };
  });
  return { kind: 'judged', passed: categories.every(({ passed }) => passed), categories };
}

/** The verdict as lines for the log of the run. */
export function formatVerdict(verdict: Verdict, url: string): string {
  if (verdict.kind === 'failed') {
    return [`Lighthouse on ${url} failed:`, ...verdict.reasons.map((reason) => `  ${reason}`)].join(
      '\n',
    );
  }
  const width = Math.max(...CATEGORIES.map((category) => category.length));
  return [
    `Lighthouse on ${url}, median of ${String(verdict.categories[0]?.runs.length ?? 0)} runs:`,
    ...verdict.categories.map(
      ({ category, runs, median: middle, minimum, passed }) =>
        `  ${category.padEnd(width)}  ${String(middle).padStart(3)}  (≥ ${String(minimum)}; runs ${runs.join(', ')})` +
        (passed ? '' : '  below the budget'),
    ),
    verdict.passed ? 'Within the budget of quality.md.' : 'Below the budget of quality.md.',
  ].join('\n');
}

/** Set to `off` where Chrome's sandbox cannot work: in CI's container (deploy.yml). */
export const SANDBOX_VARIABLE = 'SCHOLION_LIGHTHOUSE_SANDBOX';

/**
 * Whether Chrome keeps its sandbox: yes unless the variable says `off`. A container offers none,
 * so CI turns it off; on a laptop it stays on, because the page's scripts run in that browser.
 */
export function keepsSandbox(value: string | undefined): boolean {
  if (value === undefined) return true;
  if (value === 'off') return false;
  throw new Error(`${SANDBOX_VARIABLE} is either unset or "off", not ${JSON.stringify(value)}`);
}

const DISABLE_FEATURES = '--disable-features=';

/**
 * Chrome features the run switches off besides chrome-launcher's. The spare renderer is a
 * renderer process Chrome starts before any page needs it. The beta sends
 * Cross-Origin-Opener-Policy, so its page cannot stay in the blank tab's renderer and moves to
 * another process: with this feature, the spare one, started at about the time Lighthouse starts
 * recording, sometimes so that the recording misses the page's navigationStart, and the run ends
 * in NO_NAVSTART (CI, 2026-12-06: run 2 of 3, twice in about 25 runs; Lighthouse issue 15382).
 * Without it, Chrome starts the page's renderer when the navigation needs it, after the
 * recording began, as traces of both settings show. Real visitors' Chrome keeps its spare
 * renderer, so the measurement is, if anything, a little slower than theirs.
 */
export const DISABLED_CHROME_FEATURES = ['SpareRendererForSitePerProcess'] as const;

/**
 * Chrome's switches for a run against `origin`, added to chrome-launcher's `defaults`, which
 * switch off Chrome's background traffic (updates, sync, translation, safe browsing): headless;
 * resolving no host but the deployment's, and sending WebRTC only through a proxy, of which there
 * is none, so that neither the page nor Chrome reaches anything else (a STUN request to an
 * address needs no name, seen in the security review of M00-15d); the features above switched
 * off; without the sandbox only when asked. Chrome reads only the last `--disable-features`, so
 * this one repeats the features the defaults switch off.
 */
export function chromeFlags(
  origin: string,
  { sandbox, defaults }: { sandbox: boolean; defaults: readonly string[] },
): string[] {
  const { hostname } = new URL(origin);
  const disabled = defaults
    .filter((flag) => flag.startsWith(DISABLE_FEATURES))
    .flatMap((flag) => flag.slice(DISABLE_FEATURES.length).split(','))
    .filter((feature) => feature !== '');
  return [
    '--headless',
    `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ${hostname}`,
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    `${DISABLE_FEATURES}${[...new Set([...disabled, ...DISABLED_CHROME_FEATURES])].join(',')}`,
    ...(sandbox ? [] : ['--no-sandbox']),
  ];
}

/**
 * Lighthouse's options for a run in the Chrome on `port`: its default configuration (a phone with
 * simulated slow 4G and a four times slower processor), the budgeted categories only, a JSON and
 * an HTML report. Lighthouse's Node API never starts its error reporting (only its CLI does);
 * `enableErrorReporting: false` keeps it off should that change.
 */
export function lighthouseOptions(port: number): {
  port: number;
  output: ['json', 'html'];
  logLevel: 'error';
  onlyCategories: Category[];
  enableErrorReporting: false;
} {
  return {
    port,
    output: ['json', 'html'],
    logLevel: 'error',
    onlyCategories: [...CATEGORIES],
    enableErrorReporting: false,
  };
}
