// Fixture of the network guard, run by network/guards.test.ts: requests made while the file is
// imported, in beforeAll and in afterAll belong to no test, and a test marked to fail would take
// the guard's error as its expected failure, so the file must fail although both tests pass. Each
// request goes to a port of its own, so that the report lists all four.
import { get } from 'node:http';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { REMOTE } from './local-server.ts';

get(`http://${REMOTE}:8001/at-import`).on('error', () => undefined);

beforeAll(() => {
  get(`http://${REMOTE}:8002/before-all`).on('error', () => undefined);
});

afterAll(() => {
  get(`http://${REMOTE}:8003/after-all`).on('error', () => undefined);
});

it('passes: a test in a file that made requests outside its tests', () => {
  expect(true).toBe(true);
});

it.fails('passes: a test marked to fail that requests a remote address', async () => {
  await fetch(`http://${REMOTE}:8005/marked-to-fail`).catch(() => undefined);
  expect.unreachable('the failure this test is marked for');
});
