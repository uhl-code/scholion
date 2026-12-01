// Nested Vitest runs for the self-tests of the guards (docs/tech/quality.md#no-live-network): the
// shared configuration with its setup files, on the fixture files instead of the tests
// (SCHOLION_VITEST_FIXTURES=1), reported by fixture-reporter.ts.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { runNested } from '../nested-run.ts';
import { FIXTURE_REPORT_ENV } from './fixture-reporter.ts';

const PACKAGE = fileURLToPath(new URL('../..', import.meta.url));
const CONFIG = fileURLToPath(new URL('../../../../scripts/src/vitest/config.ts', import.meta.url));
const REPORTER = fileURLToPath(new URL('./fixture-reporter.ts', import.meta.url));
const VITEST = path.join(
  path.dirname(createRequire(import.meta.url).resolve('vitest/package.json')),
  'vitest.mjs',
);

const report = z.object({
  files: z.array(
    z.object({
      project: z.string(),
      file: z.string(),
      state: z.string(),
      errors: z.array(z.string()),
      tests: z.array(
        z.object({ name: z.string(), state: z.string(), errors: z.array(z.string()) }),
      ),
    }),
  ),
  unhandledErrors: z.array(z.string()),
});

export type FixtureFile = z.infer<typeof report>['files'][number];

export interface FixtureRun {
  readonly files: readonly FixtureFile[];
  /** Errors outside any file, such as one thrown after the run by a close handler. */
  readonly stderr: string;
}

/**
 * Runs the fixtures of `projects` from packages/test-utils and returns what each file and test
 * ended with. Fixtures exist to fail, so the run must end with exit code 1.
 */
export async function runFixtures(
  projects: readonly string[],
  timeout: number,
): Promise<FixtureRun> {
  const output = mkdtempSync(path.join(tmpdir(), 'scholion-fixtures-'));
  const reportFile = path.join(output, 'report.json');
  try {
    const run = await runNested(
      [
        VITEST,
        'run',
        '--config',
        CONFIG,
        ...projects.flatMap((project) => ['--project', project]),
        `--reporter=${REPORTER}`,
      ],
      {
        cwd: PACKAGE,
        env: { SCHOLION_VITEST_FIXTURES: '1', [FIXTURE_REPORT_ENV]: reportFile },
        timeout,
      },
    );
    const parsed = report.safeParse(readJson(reportFile));
    if (run.code !== 1 || !parsed.success) {
      throw new Error(
        `The nested Vitest run did not end as expected (${run.timedOut ? `killed after ${String(timeout)} ms` : `exit code ${String(run.code)}`}):\n${run.stderr}\n${run.stdout.slice(0, 2000)}`,
      );
    }
    return { files: parsed.data.files, stderr: run.stderr };
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
}

/** How a fixture test ended in `project`, or `missing` when it did not run. */
export function outcomeOf(
  run: FixtureRun,
  project: string,
  file: string,
  test: string,
): { state: string; errors: readonly string[] } {
  const found = fileOf(run, project, file)?.tests.find(({ name }) => name === test);
  return { state: found?.state ?? 'missing', errors: found?.errors ?? [] };
}

export function fileOf(run: FixtureRun, project: string, file: string): FixtureFile | undefined {
  return run.files.find((result) => result.project === project && result.file === file);
}

/** The report as JSON, or undefined when there is none (zod then says so). */
function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}
