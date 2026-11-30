// Self-test of the network guard in the Node runners: runs the fixture files in fixtures/ in a
// nested Vitest with the shared configuration and its setup files (SCHOLION_VITEST_FIXTURES=1),
// and checks from the JSON report that the loopback tests passed and every other test failed,
// and only because of the guard.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { runNested } from '../nested-run.ts';

const PACKAGE = fileURLToPath(new URL('../..', import.meta.url));
const CONFIG = fileURLToPath(new URL('../../../../scripts/src/vitest/config.ts', import.meta.url));
const VITEST = path.join(
  path.dirname(createRequire(import.meta.url).resolve('vitest/package.json')),
  'vitest.mjs',
);

const report = z.object({
  testResults: z.array(
    z.object({
      name: z.string(),
      status: z.string(),
      message: z.string(),
      assertionResults: z.array(
        z.object({
          title: z.string(),
          status: z.string(),
          failureMessages: z.array(z.string()),
        }),
      ),
    }),
  ),
});
type FileResult = z.infer<typeof report>['testResults'][number];

/** Results by fixture file name. */
let files = new Map<string, FileResult>();

beforeAll(async () => {
  files = await runFixtures();
}, 90_000);

function outcomeOf(file: string, title: string): { status: string; messages: string[] } {
  const test = files.get(file)?.assertionResults.find((result) => result.title === title);
  return { status: test?.status ?? 'missing', messages: test?.failureMessages ?? [] };
}

const PASSING = [
  ['node.fixture.ts', 'passes: requests on loopback'],
  ['node.prop.fixture.ts', 'passes: a property that requests loopback'],
  ['dom.fixture.tsx', 'passes: a component and a request on loopback'],
  ['outside-tests.fixture.ts', 'passes: a test in a file that made requests outside its tests'],
  ['outside-tests.fixture.ts', 'passes: a test marked to fail that requests a remote address'],
] as const;

const GUARDED = [
  {
    name: 'M00-13d a unit test that fetches a remote address fails, even when it catches the error',
    file: 'node.fixture.ts',
    fixture: 'fails: a fetch to a remote address that the test catches',
    line: 'Node TCP 192.0.2.1:80',
  },
  {
    name: 'M00-13d a request that the code under test sends and forgets fails its test',
    file: 'node.fixture.ts',
    fixture: 'fails: a request the code under test sends and forgets',
    line: 'Node TCP 192.0.2.1:80',
  },
  {
    name: 'M00-13d a raw connection to a remote IPv6 address fails its test',
    file: 'node.fixture.ts',
    fixture: 'fails: a raw connection to a remote IPv6 address',
    line: 'Node TCP [2001:db8::1]:443',
  },
  {
    name: "M00-13d a request in a test's own afterEach fails that test",
    file: 'node.fixture.ts',
    fixture: "fails: a request in the test's own afterEach",
    line: 'Node TCP 192.0.2.1:8004',
  },
  {
    name: 'M00-13d a property test that requests a remote address fails',
    file: 'node.prop.fixture.ts',
    fixture: 'fails: a property that requests a remote address and catches the error',
    line: 'Node TCP 192.0.2.1:80 (3×)',
  },
  {
    name: 'M00-13d a component test whose happy-dom fetch requests a remote address fails',
    file: 'dom.fixture.tsx',
    fixture: "fails: a fetch through happy-dom's window that the component catches",
    line: 'Node TCP 192.0.2.1:80',
  },
  {
    name: 'M00-13d a component test whose XMLHttpRequest requests a remote address fails',
    file: 'dom.fixture.tsx',
    fixture: "fails: an XMLHttpRequest through happy-dom's window",
    line: 'Node TCP 192.0.2.1:80',
  },
  {
    // happy-dom sends it from a child process, past the Node guard; its interceptor stops it.
    name: 'M00-13d a component test whose synchronous XMLHttpRequest requests a remote address fails',
    file: 'dom.fixture.tsx',
    fixture: "fails: a synchronous XMLHttpRequest through happy-dom's window",
    line: 'happy-dom sync GET http://192.0.2.1/sync.json',
  },
] as const;

describe('the network guard of the Node runners', () => {
  it('M00-13d requests on loopback pass in unit, property and component tests, synchronous ones included', () => {
    for (const [file, title] of PASSING) {
      expect(outcomeOf(file, title), `${file} › ${title}`).toEqual({
        status: 'passed',
        messages: [],
      });
    }
  });

  for (const { name, file, fixture, line } of GUARDED) {
    it(name, () => {
      const { status, messages } = outcomeOf(file, fixture);
      const all = messages.join('\n');
      expect(status, all).toBe('failed');
      // Only the guard failed it: each fixture catches everything else itself.
      expect(messages, all).toHaveLength(1);
      expect(messages[0], all).toMatch(/^Error: Network guard: during this test, /);
      expect(messages[0], all).toContain(`\n  ${line}\n`);
    });
  }

  it('M00-13d requests at import, in beforeAll, in afterAll and in tests marked to fail fail the file', () => {
    const file = files.get('outside-tests.fixture.ts');
    expect(file?.status).toBe('failed');
    expect(file?.message).toBe(
      [
        'Network guard: in this test file outside its tests, 3 request(s) went to an address outside loopback and were stopped. Tests use recorded responses, never the network (docs/tech/quality.md):',
        '  Node TCP 192.0.2.1:8001',
        '  Node TCP 192.0.2.1:8002',
        '  Node TCP 192.0.2.1:8003',
        'Network guard: in tests of this file that are marked to fail, 1 request(s) went to an address outside loopback and were stopped. Tests use recorded responses, never the network (docs/tech/quality.md):',
        '  Node TCP 192.0.2.1:8005',
      ].join('\n'),
    );
    // The other files failed only through their tests.
    for (const other of ['node.fixture.ts', 'node.prop.fixture.ts', 'dom.fixture.tsx']) {
      expect(files.get(other)?.message, other).toBe('');
    }
  });
});

async function runFixtures(): Promise<Map<string, FileResult>> {
  const output = mkdtempSync(path.join(tmpdir(), 'scholion-network-guard-'));
  const reportFile = path.join(output, 'report.json');
  try {
    const run = await runNested(
      [
        VITEST,
        'run',
        '--config',
        CONFIG,
        ...['unit', 'prop', 'component'].flatMap((project) => ['--project', project]),
        '--reporter=json',
        `--outputFile=${reportFile}`,
      ],
      { cwd: PACKAGE, env: { SCHOLION_VITEST_FIXTURES: '1' }, timeout: 60_000 },
    );
    const parsed = report.safeParse(readJson(reportFile));
    if (run.code !== 1 || !parsed.success) {
      throw new Error(
        `The nested Vitest run did not end as expected (${run.timedOut ? 'killed after 60 s' : `exit code ${String(run.code)}`}):\n${run.stderr}\n${run.stdout.slice(0, 2000)}`,
      );
    }
    return new Map(parsed.data.testResults.map((file) => [path.basename(file.name), file]));
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
}

/** The report as JSON, or undefined when there is none (zod then says so). */
function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}
