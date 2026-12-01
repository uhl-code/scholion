// Fixture of the network guard in Vitest browser mode, run by network/browser-mode-guard.test.ts:
// requests made while the file is imported, in beforeAll and in afterAll belong to no test, and a
// test marked to fail would take the guard's error as its expected failure, so the file must fail
// although both tests pass. Each request goes to a port of its own, so that the report lists all
// four; each is awaited, so that it has reached the trap before the guard asks.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { REMOTE } from './remote.ts';

async function request(url: string): Promise<void> {
  await fetch(url).then(
    (response) => response.body?.cancel(),
    () => undefined,
  );
}

await request(`http://${REMOTE}:8001/at-import`);

beforeAll(async () => {
  await request(`http://${REMOTE}:8002/before-all`);
});

afterAll(async () => {
  await request(`http://${REMOTE}:8003/after-all`);
});

it('passes: a test in a file that made requests outside its tests', () => {
  expect(true).toBe(true);
});

it.fails('passes: a test marked to fail that requests a remote address', async () => {
  await request(`http://${REMOTE}:8005/marked-to-fail`);
  expect.unreachable('the failure this test is marked for');
});
