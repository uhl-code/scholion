// Self-test of the guards in support/test.ts: runs the fixture tests in guards/fixtures/ in a
// nested Playwright, in every engine that runs here, and checks from its JSON report that each
// one passed or failed as it should, and failed only because of its guard.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { enginesHere } from '@scholion/test-utils/engines';
import { z } from 'zod';
import { expect, test } from '../support/test.ts';

const CLI = fileURLToPath(import.meta.resolve('@playwright/test/cli'));
const CONFIG = fileURLToPath(new URL('fixtures/playwright.config.ts', import.meta.url));

/**
 * What the nested run inherits: the engine choice, where the browsers and temporary files are,
 * and what each OS needs to start them. Nothing else, so that a variable set for the outer run
 * (PW_TEST_CONNECT_WS_ENDPOINT, PW_TEST_REUSE_CONTEXT, a JSON report file) cannot redirect it.
 */
const PASSED_ENV = [
  'CI',
  'SCHOLION_WEBKIT',
  'PLAYWRIGHT_BROWSERS_PATH',
  'PLAYWRIGHT_TRANSFORM_CACHE_DIR',
  'PATH',
  'HOME',
  'TMPDIR',
  'XDG_CACHE_HOME',
  'XDG_RUNTIME_DIR',
  'DISPLAY',
  'WAYLAND_DISPLAY',
  'LANG',
  // Windows
  'SystemRoot',
  'USERPROFILE',
  'LOCALAPPDATA',
  'TEMP',
  'TMP',
];

const error = z.object({ message: z.string().optional() });
const spec = z.object({
  title: z.string(),
  tests: z.array(
    z.object({
      projectName: z.string(),
      status: z.enum(['expected', 'unexpected', 'flaky', 'skipped']),
      results: z.array(z.object({ errors: z.array(error) })),
    }),
  ),
});
interface Suite {
  readonly specs?: z.infer<typeof spec>[] | undefined;
  readonly suites?: Suite[] | undefined;
}
const suite: z.ZodType<Suite> = z.lazy(() =>
  z.object({ specs: z.array(spec).optional(), suites: z.array(suite).optional() }),
);
const report = z.object({ suites: z.array(suite), errors: z.array(error) });

interface Outcome {
  readonly status: string;
  /** The error messages of the last attempt. */
  readonly messages: readonly string[];
}

/** Outcomes by `<engine> › <fixture title>`. */
let outcomes = new Map<string, Outcome>();

test.beforeAll(async () => {
  outcomes = await runFixtures();
});

function outcomeOf(engine: string, title: string): Outcome | undefined {
  return outcomes.get(`${engine} › ${title}`);
}

test('M00-13a pages, data: and blob: URLs and requests on loopback pass the guards', () => {
  for (const engine of enginesHere().engines) {
    expect(outcomeOf(engine, 'passes: pages, data and requests on loopback'), engine).toEqual({
      status: 'expected',
      messages: [],
    });
  }
});

const GUARDED = [
  {
    name: 'M00-13a a page that logs a console error fails its test',
    fixture: 'fails: console.error',
    guard: 'Console',
    line: 'console.error: M00-13a deliberate console error',
  },
  {
    name: 'M00-13a a page that logs a console warning fails its test',
    fixture: 'fails: console.warn',
    guard: 'Console',
    line: 'console.warn: M00-13a deliberate console warning',
  },
  {
    name: 'M00-13a an uncaught error in a page fails its test',
    fixture: 'fails: an uncaught error',
    guard: 'Console',
    line: 'uncaught Error: M00-13a deliberate uncaught error',
  },
  {
    name: 'M00-13a an unhandled rejection in a page fails its test',
    fixture: 'fails: an unhandled rejection',
    guard: 'Console',
    line: 'uncaught Error: M00-13a deliberate unhandled rejection',
  },
  {
    name: 'M00-13a a request to a remote address fails its test, even when the page catches the error',
    fixture: 'fails: a fetch to a remote address that the page catches',
    guard: 'Network',
    line: 'GET http://192.0.2.1/data.json',
  },
  {
    name: 'M00-13a a recorded redirect to a remote address fails its test',
    fixture: 'fails: a recorded redirect to a remote address',
    guard: 'Network',
    line: 'GET http://192.0.2.1/landing',
  },
  {
    name: 'M00-13a a WebSocket to a remote address from a worker fails its test',
    fixture: 'fails: a WebSocket to a remote address in a worker',
    guard: 'Network',
    line: 'CONNECT 192.0.2.1:443',
  },
  {
    name: 'M00-13a a remote request the test sends through Playwright fails it',
    fixture: 'fails: a request the test sends itself',
    guard: 'Network',
    line: 'CONNECT 192.0.2.1:80',
  },
  {
    name: 'M00-13a a remote request from a context the test opens itself fails it',
    fixture: 'fails: a request from a context the test opens itself',
    guard: 'Network',
    line: 'GET http://192.0.2.1/other.json',
  },
] as const;

for (const { name, fixture, guard, line } of GUARDED) {
  test(name, () => {
    for (const engine of enginesHere().engines) {
      const { status, messages } = outcomeOf(engine, fixture) ?? {
        status: 'missing',
        messages: [],
      };
      const all = `${engine}:\n${messages.join('\n')}`;
      expect(status, all).toBe('unexpected');
      // Only guards failed it: each fixture catches everything else itself. Chromium also logs a
      // stopped request as a console error, so a network case may carry a console report too.
      expect(
        messages.filter((message) => !/^Error: (Console|Network) guard: /.test(message)),
        all,
      ).toEqual([]);
      if (guard === 'Console') {
        expect(
          messages.filter((message) => message.startsWith('Error: Network guard: ')),
          all,
        ).toEqual([]);
      }
      expect(
        messages.find((message) => message.startsWith(`Error: ${guard} guard: `)),
        all,
      ).toContain(`\n  ${line}`);
    }
  });
}

async function runFixtures(): Promise<Map<string, Outcome>> {
  const output = mkdtempSync(path.join(tmpdir(), 'scholion-guards-'));
  try {
    const env: NodeJS.ProcessEnv = { FORCE_COLOR: '0' };
    for (const name of PASSED_ENV)
      if (process.env[name] !== undefined) env[name] = process.env[name];
    const run = await runNode(
      [CLI, 'test', '--config', CONFIG, '--reporter', 'json', '--output', output],
      env,
    );
    const parsed = report.safeParse(parseJson(run.stdout));
    if (run.code !== 1 || !parsed.success || parsed.data.errors.length > 0) {
      throw new Error(
        `The nested Playwright run did not end as expected (exit code ${String(run.code)}):\n${run.stderr}\n${run.stdout.slice(0, 2000)}`,
      );
    }
    return new Map(
      parsed.data.suites.flatMap(specsOf).flatMap(({ title, tests }) =>
        tests.map(({ projectName, status, results }) => [
          `${projectName} › ${title}`,
          {
            status,
            messages: (results.at(-1)?.errors ?? []).map(({ message }) => message ?? ''),
          },
        ]),
      ),
    );
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
}

/** The report as JSON, or undefined when the run printed something else (zod then says so). */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function specsOf(node: Suite): z.infer<typeof spec>[] {
  return [...(node.specs ?? []), ...(node.suites ?? []).flatMap(specsOf)];
}

function runNode(
  args: readonly string[],
  env: NodeJS.ProcessEnv,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}
