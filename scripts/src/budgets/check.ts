import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { z } from 'zod';
import { sectionLines, tableRows } from '../markdown.ts';
import { REPO_ROOT } from '../workspace.ts';

/** The row of the budget table in docs/tech/quality.md that this check enforces. */
export const INITIAL_JAVASCRIPT = 'Initial JavaScript (gzip), first-run page';

const QUALITY_FILE = 'docs/tech/quality.md';
const WEB_DIST = 'apps/web/dist';
/** The page a first visit loads; its chunk in the Vite manifest is keyed by the HTML file. */
const FIRST_RUN_PAGE = 'index.html';
const MANIFEST = '.vite/manifest.json';
/** The messages of one language, which the page loads with `import()` before it shows any text. */
const CATALOG = /(?:^|\/)packages\/i18n\/locales\/[^/]+\/messages\.po$/;

// Vite's build manifest (vite.dev/guide/backend-integration): one entry per chunk, keyed by its
// source; `imports` are the static imports that load with the chunk, `dynamicImports` load later.
const manifestSchema = z.record(
  z.string(),
  z.object({
    file: z.string().min(1),
    imports: z.array(z.string()).optional(),
    dynamicImports: z.array(z.string()).optional(),
  }),
);
type Manifest = z.infer<typeof manifestSchema>;

const UNITS: Readonly<Record<string, number>> = { KB: 1000, MB: 1000 * 1000 };

/**
 * The limit in bytes that the budget table of quality.md sets for `metric`, written as
 * "≤ <number> KB" or "≤ <number> MB" (1 KB = 1,000 bytes, as Vite reports sizes).
 */
export function readBudget(markdown: string, metric: string): number {
  const rows = tableRows(sectionLines(markdown, '## Performance budgets', 'quality.md'));
  const row = rows.find(([name]) => name === metric);
  if (row === undefined) throw new Error(`quality.md: no budget row "${metric}"`);
  const match = /^≤ ([\d,]+(?:\.\d+)?) (KB|MB)$/.exec(row[1] ?? '');
  const unit = UNITS[match?.[2] ?? ''];
  if (match?.[1] === undefined || unit === undefined) {
    throw new Error(`quality.md: budget "${row[1] ?? ''}" of "${metric}" is not "≤ <n> KB|MB"`);
  }
  return Math.round(Number(match[1].replaceAll(',', '')) * unit);
}

/** The output files of `entry` and of every chunk it imports statically, in load order. */
function initialFiles(manifest: Manifest, entry: string): string[] {
  const seen = new Set<string>();
  const files: string[] = [];
  const visit = (key: string): void => {
    if (seen.has(key)) return;
    seen.add(key);
    const chunk = manifest[key];
    if (chunk === undefined) throw new Error(`Vite manifest: no chunk "${key}"`);
    files.push(chunk.file);
    for (const imported of chunk.imports ?? []) visit(imported);
  };
  visit(entry);
  return files;
}

export interface FileSize {
  /** Path relative to the build folder. */
  readonly file: string;
  readonly gzipBytes: number;
}

export interface BudgetReport {
  readonly kind: 'measured';
  readonly metric: string;
  readonly limitBytes: number;
  readonly totalBytes: number;
  /** The initial JavaScript files, largest first. */
  readonly files: readonly FileSize[];
}

export type BudgetOutcome =
  BudgetReport | { readonly kind: 'missing-build'; readonly manifestFile: string };

export interface BudgetOptions {
  /** Build folder of the web app. */
  readonly distDir?: string;
  /** Overrides the limit from quality.md. */
  readonly limitBytes?: number;
}

/**
 * Measures the JavaScript a first visit loads (gzip, default level) against its budget: the page
 * with everything it imports statically, and the largest catalog of messages, because a visitor
 * loads exactly one before the first text.
 */
export function checkInitialJavaScript(options: BudgetOptions = {}): BudgetOutcome {
  const distDir = options.distDir ?? path.join(REPO_ROOT, WEB_DIST);
  const manifestFile = path.join(distDir, MANIFEST);
  if (!existsSync(manifestFile)) return { kind: 'missing-build', manifestFile };

  const parsed = manifestSchema.safeParse(JSON.parse(readFileSync(manifestFile, 'utf8')));
  if (!parsed.success) {
    throw new Error(`${manifestFile} is not a Vite manifest: ${z.prettifyError(parsed.error)}`);
  }
  const manifest = parsed.data;
  const measure = (files: readonly string[]): FileSize[] =>
    files
      .filter((file) => /\.m?js$/.test(file))
      .map((file) => ({ file, gzipBytes: gzipSync(readFileSync(path.join(distDir, file))).length }))
      .sort((a, b) => b.gzipBytes - a.gzipBytes || a.file.localeCompare(b.file));
  const page = initialFiles(manifest, FIRST_RUN_PAGE);
  const catalogs = Object.keys(manifest)
    .filter((key) => CATALOG.test(key))
    .map((key) => manifest[key]?.file ?? '')
    .filter((file) => !page.includes(file));
  // Every app has one; without this the budget would quietly leave out what it no longer finds.
  if (catalogs.length === 0) {
    throw new Error(`${manifestFile} names no catalog of messages, which the budget includes.`);
  }
  const files = measure([
    ...page,
    ...measure(catalogs)
      .slice(0, 1)
      .map(({ file }) => file),
  ]);

  return {
    kind: 'measured',
    metric: INITIAL_JAVASCRIPT,
    limitBytes:
      options.limitBytes ??
      readBudget(readFileSync(path.join(REPO_ROOT, QUALITY_FILE), 'utf8'), INITIAL_JAVASCRIPT),
    totalBytes: files.reduce((sum, { gzipBytes }) => sum + gzipBytes, 0),
    files,
  };
}

export const isWithinBudget = (report: BudgetReport): boolean =>
  report.totalBytes <= report.limitBytes;

const kilobytes = (bytes: number): string => `${(bytes / 1000).toFixed(1)} KB`;

/** One line when the report is within budget; otherwise also the largest files. */
export function formatReport(report: BudgetReport): string {
  const { metric, limitBytes, totalBytes, files } = report;
  if (isWithinBudget(report)) {
    return `Budgets: ${metric}: ${kilobytes(totalBytes)} of ${kilobytes(limitBytes)}, ${kilobytes(limitBytes - totalBytes)} to spare.`;
  }
  return [
    `Budgets: ${metric}: ${kilobytes(totalBytes)} is ${kilobytes(totalBytes - limitBytes)} over the limit of ${kilobytes(limitBytes)} (${QUALITY_FILE}#performance-budgets).`,
    'Largest files (gzip):',
    ...files
      .slice(0, 10)
      .map(({ file, gzipBytes }) => `  ${kilobytes(gzipBytes).padStart(10)}  ${file}`),
    'Load what the first-run page does not need lazily, with import().',
  ].join('\n');
}
