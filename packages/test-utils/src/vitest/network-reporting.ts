// How the network guards fail tests in Vitest (docs/tech/quality.md#no-live-network), shared by the
// setup file of the Node projects and that of the browser project. Each setup file comes first in
// its project and the configuration pins `sequence.hooks: 'stack'`, so these after-hooks run last
// and see what the test's own hooks did.
import { afterAll, afterEach, beforeEach } from 'vitest';
import { networkReport } from '../network/request-log.ts';

/** A guard's log: in Node the guard itself, in the browser the commands that ask the trap. */
export interface StoppedRequests {
  readonly beginTest: () => void | Promise<void>;
  readonly endTest: () => string[] | Promise<string[]>;
  readonly takeOutsideTests: () => string[] | Promise<string[]>;
}

function fail(report: readonly string[]): void {
  if (report.length > 0) throw new Error(report.join('\n'));
}

/**
 * After each test, fails it with what the guard stopped during it, even when the test caught the
 * error. After a file's last test, fails the file with what was stopped while it was imported, in
 * beforeAll or afterAll, between tests, or in a test marked to fail (`it.fails`), which would
 * otherwise count the guard's error as its expected failure.
 */
export function failTestsOnStoppedRequests(guard: StoppedRequests): void {
  const inFailingTests: string[] = [];

  beforeEach(async () => {
    await guard.beginTest();
  });

  afterEach(async ({ task }) => {
    const requests = await guard.endTest();
    if (task.fails === true) inFailingTests.push(...requests);
    else fail(networkReport(requests, 'during this test'));
  });

  afterAll(async () => {
    fail([
      ...networkReport(await guard.takeOutsideTests(), 'in this test file outside its tests'),
      ...networkReport(inFailingTests.splice(0), 'in tests of this file that are marked to fail'),
    ]);
  });
}
