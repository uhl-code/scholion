// Setup file of the `unit`, `prop` and `component` projects: the network guard of test code that
// runs in Node (docs/tech/quality.md#no-live-network). A connection outside loopback is stopped
// where it starts, and the test that made it fails afterwards, even when the test or the code
// under test caught the error. This file's hooks are registered first, so its afterEach and
// afterAll run last and see what the test's own hooks did (`sequence.hooks: 'stack'`, set in the
// shared configuration).
import { afterAll, afterEach, beforeEach } from 'vitest';
import { guardHappyDomSyncRequests, type HappyDomApi } from '../network/happy-dom-guard.ts';
import { guardNodeNetwork } from '../network/node-guard.ts';
import { networkReport } from '../network/request-log.ts';

const guard = guardNodeNetwork();

// The component project's window: happy-dom sends synchronous requests from a child process.
const happyDOM = Reflect.get(globalThis, 'happyDOM') as HappyDomApi | undefined;
if (happyDOM !== undefined) guardHappyDomSyncRequests(happyDOM, guard);

function fail(report: readonly string[]): void {
  if (report.length > 0) throw new Error(report.join('\n'));
}

/** Requests of tests marked to fail (`it.fails`), which would count the guard's error as theirs. */
const inFailingTests: string[] = [];

beforeEach(() => {
  guard.beginTest();
});

afterEach(({ task }) => {
  const requests = guard.endTest();
  if (task.fails === true) inFailingTests.push(...requests);
  else fail(networkReport(requests, 'during this test'));
});

// While the file was imported, in beforeAll or afterAll, between tests, or in tests marked to fail.
afterAll(() => {
  fail([
    ...networkReport(guard.takeOutsideTests(), 'in this test file outside its tests'),
    ...networkReport(inFailingTests.splice(0), 'in tests of this file that are marked to fail'),
  ]);
});
