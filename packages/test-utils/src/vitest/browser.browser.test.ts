import { expect, it } from 'vitest';

it('M00-13 browser tests write and read the origin private file system', async () => {
  const root = await navigator.storage.getDirectory();
  const handle = await root.getFileHandle('m00-13.txt', { create: true });
  const writable = await handle.createWritable();
  await writable.write('Scholion');
  await writable.close();

  expect(await (await handle.getFile()).text()).toBe('Scholion');
  await root.removeEntry('m00-13.txt');
});

it('M00-13 browser tests run module workers', async () => {
  const worker = new Worker(new URL('./echo-worker.ts', import.meta.url), { type: 'module' });
  const reply = new Promise<unknown>((resolve) => {
    worker.addEventListener(
      'message',
      (event: MessageEvent<unknown>) => {
        resolve(event.data);
      },
      { once: true },
    );
  });
  worker.postMessage('Scholion');

  expect(await reply).toBe('SCHOLION');
  worker.terminate();
});
