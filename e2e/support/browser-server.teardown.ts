// Teardown of the project `browser-server`: runs once the visual projects are done.
import { stopBrowserServer } from './browser-server.ts';
import { test } from './test.ts';

test('M00-13b the container of the visual projects stops', async () => {
  await stopBrowserServer();
});
