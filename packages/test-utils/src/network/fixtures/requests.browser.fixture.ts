// Fixture tests of the network guard in Vitest browser mode, run by network/browser-mode-guard.test.ts
// in a nested Vitest with the shared configuration (SCHOLION_VITEST_FIXTURES=1), in every engine
// that runs here. The first must pass; every other one must fail, and only because of the guard:
// each catches its own errors, so no assertion fails it.
import { expect, it } from 'vitest';
import { REMOTE } from './remote.ts';

/** Sends a request and waits for its end, whatever it is; the trap answers with a refusal. */
async function request(url: string): Promise<void> {
  await fetch(url).then(
    (response) => response.body?.cancel(),
    () => undefined,
  );
}

it('passes: requests on loopback, data: and blob: URLs', async () => {
  // Vitest serves the test modules from loopback.
  expect((await fetch(new URL('./remote.ts', import.meta.url))).ok).toBe(true);
  expect(await (await fetch('data:text/plain,local')).text()).toBe('local');
  const blob = URL.createObjectURL(new Blob(['local']));
  expect(await (await fetch(blob)).text()).toBe('local');
  URL.revokeObjectURL(blob);
});

it('fails: a fetch to a remote address that the test catches', async () => {
  await request(`http://${REMOTE}/data.json`);
});

it('fails: an HTTPS fetch to a remote address', async () => {
  await request(`https://${REMOTE}/secure.json`);
});

it('fails: a fetch from a module worker', async () => {
  const worker = new Worker(new URL('./fetch-worker.ts', import.meta.url), { type: 'module' });
  const done = new Promise<void>((resolve) => {
    worker.addEventListener(
      'message',
      () => {
        resolve();
      },
      { once: true },
    );
  });
  worker.postMessage(`http://${REMOTE}/from-worker.json`);
  await done;
  worker.terminate();
});

it('fails: a WebSocket to a remote address', async () => {
  const socket = new WebSocket(`ws://${REMOTE}/socket`);
  await new Promise((resolve) => {
    socket.addEventListener('close', resolve, { once: true });
  });
});
