// Self-test of the network guard in the Node runners: runs the fixture files in fixtures/ in a
// nested Vitest with the shared configuration and its setup files (vitest/fixture-run.ts), and
// checks from its report that the loopback tests passed and every other test failed, and only
// because of the guard.
import { beforeAll, describe, expect, it } from 'vitest';
import { fileOf, type FixtureRun, outcomeOf, runFixtures } from '../vitest/fixture-run.ts';

let run: FixtureRun = { files: [], stderr: '' };

beforeAll(async () => {
  run = await runFixtures(['unit', 'prop', 'component'], 60_000);
}, 90_000);

const PASSING = [
  ['unit', 'node.fixture.ts', 'passes: requests on loopback'],
  ['prop', 'node.prop.fixture.ts', 'passes: a property that requests loopback'],
  ['component', 'dom.fixture.tsx', 'passes: a component and a request on loopback'],
  [
    'unit',
    'outside-tests.fixture.ts',
    'passes: a test in a file that made requests outside its tests',
  ],
  [
    'unit',
    'outside-tests.fixture.ts',
    'passes: a test marked to fail that requests a remote address',
  ],
] as const;

const GUARDED = [
  {
    name: 'M00-13d a unit test that fetches a remote address fails, even when it catches the error',
    project: 'unit',
    file: 'node.fixture.ts',
    fixture: 'fails: a fetch to a remote address that the test catches',
    line: 'Node TCP 192.0.2.1:80',
  },
  {
    name: 'M00-13d a request that the code under test sends and forgets fails its test',
    project: 'unit',
    file: 'node.fixture.ts',
    fixture: 'fails: a request the code under test sends and forgets',
    line: 'Node TCP 192.0.2.1:80',
  },
  {
    name: 'M00-13d a raw connection to a remote IPv6 address fails its test',
    project: 'unit',
    file: 'node.fixture.ts',
    fixture: 'fails: a raw connection to a remote IPv6 address',
    line: 'Node TCP [2001:db8::1]:443',
  },
  {
    name: "M00-13d a request in a test's own afterEach fails that test",
    project: 'unit',
    file: 'node.fixture.ts',
    fixture: "fails: a request in the test's own afterEach",
    line: 'Node TCP 192.0.2.1:8004',
  },
  {
    name: 'M00-13d a property test that requests a remote address fails',
    project: 'prop',
    file: 'node.prop.fixture.ts',
    fixture: 'fails: a property that requests a remote address and catches the error',
    line: 'Node TCP 192.0.2.1:80 (3×)',
  },
  {
    name: 'M00-13d a component test whose happy-dom fetch requests a remote address fails',
    project: 'component',
    file: 'dom.fixture.tsx',
    fixture: "fails: a fetch through happy-dom's window that the component catches",
    line: 'Node TCP 192.0.2.1:80',
  },
  {
    name: 'M00-13d a component test whose XMLHttpRequest requests a remote address fails',
    project: 'component',
    file: 'dom.fixture.tsx',
    fixture: "fails: an XMLHttpRequest through happy-dom's window",
    line: 'Node TCP 192.0.2.1:80',
  },
  {
    // happy-dom sends it from a child process, past the Node guard; its interceptor stops it.
    name: 'M00-13d a component test whose synchronous XMLHttpRequest requests a remote address fails',
    project: 'component',
    file: 'dom.fixture.tsx',
    fixture: "fails: a synchronous XMLHttpRequest through happy-dom's window",
    line: 'happy-dom sync GET http://192.0.2.1/sync.json',
  },
] as const;

describe('the network guard of the Node runners', () => {
  it("M00-13e a request from Vitest's main process fails the run once Vitest closes", () => {
    expect(run.stderr).toContain(
      [
        "Network guard: in Vitest's main process, 1 request(s) went to an address outside loopback and were stopped. Tests use recorded responses, never the network (docs/tech/quality.md):",
        '  Node TCP 192.0.2.1:8006',
      ].join('\n'),
    );
  });

  it('M00-13d requests on loopback pass in unit, property and component tests, synchronous ones included', () => {
    for (const [project, file, title] of PASSING) {
      expect(outcomeOf(run, project, file, title), `${project} › ${file} › ${title}`).toEqual({
        state: 'passed',
        errors: [],
      });
    }
  });

  for (const { name, project, file, fixture, line } of GUARDED) {
    it(name, () => {
      const { state, errors } = outcomeOf(run, project, file, fixture);
      const all = errors.join('\n');
      expect(state, all).toBe('failed');
      // Only the guard failed it: each fixture catches everything else itself.
      expect(errors, all).toHaveLength(1);
      expect(errors[0], all).toMatch(/^Network guard: during this test, /);
      expect(errors[0]?.split('\n'), all).toContain(`  ${line}`);
    });
  }

  it('M00-13d requests at import, in beforeAll, in afterAll and in tests marked to fail fail the file', () => {
    const file = fileOf(run, 'unit', 'outside-tests.fixture.ts');
    expect(file?.state).toBe('failed');
    expect(file?.errors).toEqual([
      [
        'Network guard: in this test file outside its tests, 3 request(s) went to an address outside loopback and were stopped. Tests use recorded responses, never the network (docs/tech/quality.md):',
        '  Node TCP 192.0.2.1:8001',
        '  Node TCP 192.0.2.1:8002',
        '  Node TCP 192.0.2.1:8003',
        'Network guard: in tests of this file that are marked to fail, 1 request(s) went to an address outside loopback and were stopped. Tests use recorded responses, never the network (docs/tech/quality.md):',
        '  Node TCP 192.0.2.1:8005',
      ].join('\n'),
    ]);
    // The other files failed only through their tests.
    for (const [project, other] of [
      ['unit', 'node.fixture.ts'],
      ['prop', 'node.prop.fixture.ts'],
      ['component', 'dom.fixture.tsx'],
    ] as const) {
      expect(fileOf(run, project, other)?.errors, other).toEqual([]);
    }
  });
});
