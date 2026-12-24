// The app's content security policy forbids `new Function`, and zod uses it unless told not to.
// Nothing here may import zod or a schema before the test does.
import { afterEach, expect, it, vi } from 'vitest';
import keyFiles from '../../../fixtures/crypto/key-files.json?raw';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('ENC-01: reading a key file generates no code', async () => {
  const [{ keyFile }] = JSON.parse(keyFiles) as [{ keyFile: { content: unknown } }];
  const generate = vi.fn();
  vi.stubGlobal('Function', generate);
  const { readKeyFile } = await import('./key-file.ts');
  const file = new TextEncoder().encode(JSON.stringify(keyFile.content));
  expect(readKeyFile(file).ok).toBe(true);
  expect(generate).not.toHaveBeenCalled();
});
