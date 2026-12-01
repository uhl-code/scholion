// Self-test of the network guard in Vitest browser mode: runs the browser fixture files in
// fixtures/ in a nested Vitest with the shared configuration (vitest/fixture-run.ts), in every
// engine that runs here, and checks from its report that the loopback test passed and every other
// test failed, and only because of the trap of its engine.
import { beforeAll, describe, expect, it } from 'vitest';
import { enginesHere } from '../engines.ts';
import { fileOf, type FixtureRun, outcomeOf, runFixtures } from '../vitest/fixture-run.ts';

const { engines } = enginesHere();

let run: FixtureRun = { files: [], stderr: '' };

beforeAll(async () => {
  run = await runFixtures(['browser'], 90_000);
}, 120_000);

const GUARDED = [
  {
    name: 'a fetch to a remote address fails its test, even when the test catches the error',
    fixture: 'fails: a fetch to a remote address that the test catches',
    line: 'GET http://192.0.2.1/data.json',
  },
  {
    name: 'an HTTPS fetch to a remote address fails its test',
    fixture: 'fails: an HTTPS fetch to a remote address',
    line: 'CONNECT 192.0.2.1:443',
  },
  {
    name: 'a fetch from a worker fails its test',
    fixture: 'fails: a fetch from a module worker',
    line: 'GET http://192.0.2.1/from-worker.json',
  },
  {
    name: 'a WebSocket to a remote address fails its test',
    fixture: 'fails: a WebSocket to a remote address',
    line: 'CONNECT 192.0.2.1:80',
    // Chromium and Firefox tunnel a WebSocket through the proxy; WebKit sends its upgrade request
    // to the proxy as it is (seen in CI, M00-14). The trap stops both.
    webkit: 'WebSocket ws://192.0.2.1/socket',
  },
] as const;

describe.each(engines)('the network guard of Vitest browser mode in %s', (engine) => {
  const project = `browser (${engine})`;

  it('M00-13e requests on loopback, data: and blob: URLs pass', () => {
    expect(
      outcomeOf(
        run,
        project,
        'requests.browser.fixture.ts',
        'passes: requests on loopback, data: and blob: URLs',
      ),
    ).toEqual({ state: 'passed', errors: [] });
  });

  for (const guarded of GUARDED) {
    const { name, fixture } = guarded;
    const line = engine === 'webkit' && 'webkit' in guarded ? guarded.webkit : guarded.line;
    it(`M00-13e ${name}`, () => {
      const { state, errors } = outcomeOf(run, project, 'requests.browser.fixture.ts', fixture);
      const all = errors.join('\n');
      expect(state, all).toBe('failed');
      // Only the guard failed it: each fixture catches everything else itself.
      expect(errors, all).toEqual([
        [
          'Network guard: during this test, 1 request(s) went to an address outside loopback and were stopped. Tests use recorded responses, never the network (docs/tech/quality.md):',
          `  ${line}`,
        ].join('\n'),
      ]);
    });
  }

  it('M00-13e requests at import, in beforeAll, in afterAll and in tests marked to fail fail the file', () => {
    const file = fileOf(run, project, 'outside-tests.browser.fixture.ts');
    expect(file?.state).toBe('failed');
    expect(file?.errors).toEqual([
      [
        'Network guard: in this test file outside its tests, 3 request(s) went to an address outside loopback and were stopped. Tests use recorded responses, never the network (docs/tech/quality.md):',
        '  GET http://192.0.2.1:8001/at-import',
        '  GET http://192.0.2.1:8002/before-all',
        '  GET http://192.0.2.1:8003/after-all',
        'Network guard: in tests of this file that are marked to fail, 1 request(s) went to an address outside loopback and were stopped. Tests use recorded responses, never the network (docs/tech/quality.md):',
        '  GET http://192.0.2.1:8005/marked-to-fail',
      ].join('\n'),
    ]);
    expect(file?.tests.map(({ state }) => state)).toEqual(['passed', 'passed']);
    // The other file failed only through its tests.
    expect(fileOf(run, project, 'requests.browser.fixture.ts')?.errors).toEqual([]);
  });
});

it('M00-13e the browser fixtures ran in every engine that runs here, and nothing arrived after the last test', () => {
  expect(new Set(run.files.map(({ project }) => project))).toEqual(
    new Set(engines.map((engine) => `browser (${engine})`)),
  );
  expect(run.stderr).not.toContain('Network guard');
});
