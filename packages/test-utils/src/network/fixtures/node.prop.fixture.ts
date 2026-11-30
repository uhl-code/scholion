// Fixture tests of the network guard in property tests, run by network/guards.test.ts. The first
// must pass; the second must fail, and only because of the guard.
import fc from 'fast-check';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type LocalServer, REMOTE, serveLocally } from './local-server.ts';

let server: LocalServer;
beforeAll(async () => {
  server = await serveLocally();
});
afterAll(async () => {
  await server.close();
});

it('passes: a property that requests loopback', async () => {
  await fc.assert(
    fc.asyncProperty(fc.nat(), async (n) => {
      expect(await (await fetch(`${server.origin}/${String(n)}`)).text()).toBe('local');
    }),
    { numRuns: 3 },
  );
});

it('fails: a property that requests a remote address and catches the error', async () => {
  await fc.assert(
    fc.asyncProperty(fc.nat(), async (n) => {
      await fetch(`http://${REMOTE}/${String(n)}`).catch(() => undefined);
    }),
    { numRuns: 3 },
  );
});
