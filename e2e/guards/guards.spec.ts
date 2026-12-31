// Self-test of the guards in support/test.ts: runs the fixture tests in guards/fixtures/ in a
// nested Playwright, in every engine that runs here, and checks from its JSON report that each
// one passed or failed as it should, and failed only because of its guard.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { enginesHere } from '@scholion/test-utils/engines';
import { runNested } from '@scholion/test-utils/nested-run';
import { z } from 'zod';
import { expect, test } from '../support/test.ts';

const CLI = fileURLToPath(import.meta.resolve('@playwright/test/cli'));
const CONFIG = fileURLToPath(new URL('fixtures/playwright.config.ts', import.meta.url));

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

test('M00-13a, M00-13d requests on loopback pass the guards from the page and from Node, as do data: and blob: URLs', () => {
  for (const engine of enginesHere().engines) {
    expect(outcomeOf(engine, 'passes: pages, data and requests on loopback'), engine).toEqual({
      status: 'expected',
      messages: [],
    });
  }
});

test('M00-11c a console error that the spec names as known passes the console guard', () => {
  for (const engine of enginesHere().engines) {
    expect(outcomeOf(engine, 'passes: a console error the spec names as known'), engine).toEqual({
      status: 'expected',
      messages: [],
    });
  }
});

test('M00-13a a first navigation that WebKit loses is made again, and the report says so', () => {
  for (const engine of enginesHere().engines) {
    expect(
      outcomeOf(engine, 'passes: a first navigation that WebKit loses is made again'),
      engine,
    ).toEqual({ status: 'expected', messages: [] });
  }
});

test('M00-09l a window that is not private has the private file system, in every engine', () => {
  for (const engine of enginesHere().engines) {
    expect(outcomeOf(engine, 'passes: a file in the private file system'), engine).toEqual({
      status: 'expected',
      messages: [],
    });
  }
});

interface Guarded {
  readonly name: string;
  readonly fixture: string;
  readonly guard: 'Console' | 'Network';
  /** The line the guard's report must contain. */
  readonly line: string;
  /** What WebKit does instead, seen in CI (M00-14): another wording, or a refusal by Playwright. */
  readonly webkit?: { readonly line: string } | { readonly refusal: string };
}

const GUARDED: readonly Guarded[] = [
  {
    name: 'M00-09l a console error fails its test in a window that is not private, too',
    fixture: 'fails: console.error in a window that is not private',
    guard: 'Console',
    line: 'console.error: M00-09l deliberate console error',
  },
  {
    name: 'M00-09l a request to a remote address fails its test in a window that is not private, too',
    fixture: 'fails: a fetch to a remote address in a window that is not private',
    guard: 'Network',
    line: 'GET http://192.0.2.1/profile.json',
  },
  {
    name: 'M00-13a a page that logs a console error fails its test',
    fixture: 'fails: console.error',
    guard: 'Console',
    line: 'console.error: M00-13a deliberate console error',
  },
  {
    name: 'M00-11c a console error fails its test even when the spec names another as known',
    fixture: 'fails: a console error other than the one the spec names',
    guard: 'Console',
    line: 'console.error: M00-11c known console error, and more',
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
    webkit: {
      line: 'uncaught Unhandled Promise Rejection: Error: M00-13a deliberate unhandled rejection',
    },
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
    // WebKit cannot fulfil a request with a redirect, so no recording can lead a page to a live hop.
    webkit: { refusal: 'route.fulfill: Cannot fulfill with redirect status: 302' },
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
    name: "M00-13d a remote request from the spec's own Node code fails its test",
    fixture: "fails: a fetch from the spec's own Node code that it catches",
    guard: 'Network',
    line: 'Node TCP 192.0.2.1:80',
  },
  {
    name: 'M00-13a a remote request from a context the test opens itself fails it',
    fixture: 'fails: a request from a context the test opens itself',
    guard: 'Network',
    line: 'GET http://192.0.2.1/other.json',
  },
];

for (const { name, fixture, guard, line: usual, webkit } of GUARDED) {
  test(name, () => {
    for (const engine of enginesHere().engines) {
      const { status, messages } = outcomeOf(engine, fixture) ?? {
        status: 'missing',
        messages: [],
      };
      const all = `${engine}:\n${messages.join('\n')}`;
      expect(status, all).toBe('unexpected');
      if (engine === 'webkit' && webkit !== undefined && 'refusal' in webkit) {
        // Playwright refused the fixture's own step, and no guard had anything to stop.
        expect(
          messages.some((message) => message.startsWith(`Error: ${webkit.refusal}`)),
          all,
        ).toBe(true);
        expect(
          messages.filter((message) => message.includes(' guard: ')),
          all,
        ).toEqual([]);
        continue;
      }
      const line =
        engine === 'webkit' && webkit !== undefined && 'line' in webkit ? webkit.line : usual;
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
    // The nested run inherits only what it needs (nested-run.ts), so that a variable set for this run
    // (PW_TEST_CONNECT_WS_ENDPOINT, PW_TEST_REUSE_CONTEXT, a JSON report file) cannot redirect it.
    const run = await runNested(
      [CLI, 'test', '--config', CONFIG, '--reporter', 'json', '--output', output],
      // Inside the 120 s the project `guards` gives each test, its beforeAll included.
      { timeout: 100_000 },
    );
    const parsed = report.safeParse(parseJson(run.stdout));
    if (run.code !== 1 || !parsed.success || parsed.data.errors.length > 0) {
      throw new Error(
        `The nested Playwright run did not end as expected (${run.timedOut ? 'killed after 100 s' : `exit code ${String(run.code)}`}):\n${run.stderr}\n${run.stdout.slice(0, 2000)}`,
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
