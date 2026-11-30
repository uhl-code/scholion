// Fixture tests of the network guard in Node, run by network/guards.test.ts in a nested Vitest with
// the shared configuration (SCHOLION_VITEST_FIXTURES=1). The first must pass; every other one must
// fail, and only because of the guard: each catches its own errors, so no assertion fails it.
import { get } from 'node:http';
import { connect } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { type LocalServer, REMOTE, REMOTE_V6, serveLocally } from './local-server.ts';

let server: LocalServer;
beforeAll(async () => {
  server = await serveLocally();
});
afterAll(async () => {
  await server.close();
});

it('passes: requests on loopback', async () => {
  expect(await (await fetch(server.origin)).text()).toBe('local');
  expect(await (await fetch(server.origin.replace('127.0.0.1', 'localhost'))).text()).toBe('local');
});

it('fails: a fetch to a remote address that the test catches', async () => {
  const outcome = await fetch(`http://${REMOTE}/data.json`).then(
    () => 'answered',
    () => 'stopped',
  );
  expect(outcome).toBe('stopped');
});

it('fails: a request the code under test sends and forgets', () => {
  get(`http://${REMOTE}/beacon`).on('error', () => undefined);
});

it('fails: a raw connection to a remote IPv6 address', async () => {
  const socket = connect(443, REMOTE_V6);
  await new Promise((resolve) => socket.once('error', resolve));
});

describe('a test whose own afterEach sends a request', () => {
  afterEach(() => {
    get(`http://${REMOTE}:8004/after-each`).on('error', () => undefined);
  });

  it("fails: a request in the test's own afterEach", () => {
    expect(true).toBe(true);
  });
});
