import { expect, it } from 'vitest';
import { fileKey, importProjectKey } from './project-key.ts';

it('ENC-01: the bytes of a project key are overwritten once it is imported', async () => {
  const raw = new Uint8Array(32).fill(7);
  await importProjectKey(raw, 0);
  expect(raw).toEqual(new Uint8Array(32));
});

it('ENC-01: no key can be read out again', async () => {
  const key = await importProjectKey(new Uint8Array(32).fill(7), 0);
  const file = await fileKey(key, new Uint8Array(32), 'encrypt');
  for (const each of [key.hkdf, key.commitment, file]) {
    expect(each.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', each)).rejects.toThrow();
  }
  expect(key.hkdf.usages).toEqual(['deriveKey']);
  expect(file.usages).toEqual(['encrypt']);
});

it.each([0, 16, 31, 33, 64])('ENC-01: refuses a project key of %i bytes', async (length) => {
  const raw = new Uint8Array(length).fill(7);
  await expect(importProjectKey(raw, 0)).rejects.toThrow(RangeError);
  expect(raw).toEqual(new Uint8Array(length));
});

it.each([-1, 0.5, 2 ** 32, Number.NaN])('ENC-01: refuses the key epoch %d', async (epoch) => {
  await expect(importProjectKey(new Uint8Array(32), epoch)).rejects.toThrow(RangeError);
});
