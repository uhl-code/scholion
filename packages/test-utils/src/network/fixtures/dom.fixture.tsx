// Fixture tests of the network guard in component tests (happy-dom), run by network/guards.test.ts.
// The first must pass; every other one must fail, and only because of the guard.
import { render, screen } from '@testing-library/react';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type LocalServer, REMOTE, serveLocally } from './local-server.ts';

let server: LocalServer;
beforeAll(async () => {
  server = await serveLocally();
});
afterAll(async () => {
  await server.close();
});

it('passes: a component and a request on loopback', async () => {
  render(<p>Guarded</p>);
  expect(screen.getByText('Guarded')).toBeInstanceOf(HTMLParagraphElement);
  expect(await (await window.fetch(server.origin)).text()).toBe('local');
  // A synchronous request blocks this process, so it cannot reach the server above; a data: URL
  // shows that the guard of synchronous requests lets local URLs through.
  const request = new window.XMLHttpRequest();
  request.open('GET', 'data:text/plain,local', false);
  request.send();
  expect(request.responseText).toBe('local');
});

it("fails: a fetch through happy-dom's window that the component catches", async () => {
  const outcome = await window.fetch(`http://${REMOTE}/data.json`).then(
    () => 'answered',
    () => 'stopped',
  );
  expect(outcome).toBe('stopped');
});

it("fails: an XMLHttpRequest through happy-dom's window", async () => {
  const request = new window.XMLHttpRequest();
  const done = new Promise((resolve) => {
    request.addEventListener('loadend', resolve);
  });
  request.open('GET', `http://${REMOTE}/data.json`);
  request.send();
  await done;
});

it("fails: a synchronous XMLHttpRequest through happy-dom's window", () => {
  const request = new window.XMLHttpRequest();
  request.addEventListener('error', () => undefined);
  request.open('GET', `http://${REMOTE}/sync.json`, false);
  try {
    request.send();
  } catch {
    // A browser throws a NetworkError here; happy-dom dispatches an error event instead.
  }
});
