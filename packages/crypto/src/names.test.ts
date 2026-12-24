import { describe, expect, it } from 'vitest';
import { attachmentName, hasKeyIdentifier, keyFileName, keyIdentifier } from './names.ts';
import { projectKey } from './testing/files.ts';

const PROJECT = 'prj-0000test';
const key = await projectKey(1);
const identifier = await keyIdentifier(key, PROJECT);

describe('the key identifier', () => {
  it('ENC-08: recognises the same key of the same project', async () => {
    expect(identifier).toMatch(/^[0-9a-f]{64}$/u);
    expect(await hasKeyIdentifier(await projectKey(1), PROJECT, identifier)).toBe(true);
  });

  it('ENC-08: notices another key, another epoch and another project', async () => {
    expect(await hasKeyIdentifier(await projectKey(2), PROJECT, identifier)).toBe(false);
    expect(await hasKeyIdentifier(await projectKey(1, 1), PROJECT, identifier)).toBe(false);
    expect(await hasKeyIdentifier(key, 'prj-0001test', identifier)).toBe(false);
  });

  it.each(['', 'x', identifier.slice(2), `${identifier}00`, identifier.toUpperCase()])(
    'ENC-08: is not what a damaged memory holds: %j',
    async (remembered) => {
      expect(await hasKeyIdentifier(key, PROJECT, remembered)).toBe(false);
    },
  );
});

describe('the name of a key file', () => {
  it('ENC-08: is the same for the same key and another one for every other', async () => {
    const name = await keyFileName(key, PROJECT);
    expect(name).toBe(`keys/0-${identifier.slice(0, 16)}.json`);
    expect(await keyFileName(await projectKey(1), PROJECT)).toBe(name);
    expect(await keyFileName(await projectKey(2), PROJECT)).not.toBe(name);
    expect(await keyFileName(await projectKey(1, 12), PROJECT)).toMatch(/^keys\/12-/u);
  });
});

describe('the name of an attachment', () => {
  const hash = new Uint8Array(32).fill(3);

  it('ENC-01: is the same for the same content, and tells nobody without the key which', async () => {
    const name = await attachmentName(key, hash);
    expect(name).toMatch(/^[0-9a-f]{64}$/u);
    expect(await attachmentName(await projectKey(1), hash.slice())).toBe(name);
    expect(await attachmentName(await projectKey(2), hash)).not.toBe(name);
    expect(await attachmentName(key, new Uint8Array(32).fill(4))).not.toBe(name);
  });

  it('ENC-01: is made from a SHA-256 only', async () => {
    await expect(attachmentName(key, new Uint8Array(20))).rejects.toThrow(RangeError);
  });
});
