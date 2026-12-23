import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FilePlace, freshRandomness, open, seal, sealWith } from './envelope.ts';
import * as api from './index.ts';
import { plainHeader } from './header.ts';
import { fileKey } from './project-key.ts';
import {
  contentOfLength,
  HEADER_BYTES,
  PLACE,
  projectKey,
  putTogether,
  sameBytes,
  takeApart,
} from './testing/files.ts';
import { toHex } from './testing/vectors.ts';
import type { Bytes } from './result.ts';

const damaged = { ok: false, error: { code: 'damaged' } };
const wrongKey = { ok: false, error: { code: 'wrong-key' } };

afterEach(() => vi.restoreAllMocks());

describe('opening a file', () => {
  it('ENC-01: refuses a plain file in place of an encrypted one', async () => {
    const plain = putTogether({ header: plainHeader(), segments: [contentOfLength(100)] });
    expect(await open(await projectKey(1), PLACE, plain)).toEqual({
      ok: false,
      error: { code: 'not-encrypted' },
    });
  });

  it('ENC-01: names the epoch of the key that a file needs', async () => {
    const file = await seal(await projectKey(1, 2), PLACE, contentOfLength(10));
    expect(await open(await projectKey(1, 3), PLACE, file)).toEqual({
      ok: false,
      error: { code: 'other-key-epoch', epoch: 2 },
    });
  });

  it('ENC-01: a header rewritten to the epoch of the key at hand does not help', async () => {
    const file = await seal(await projectKey(1, 2), PLACE, contentOfLength(10));
    file[9] = 3;
    expect(await open(await projectKey(1, 3), PLACE, file)).toEqual(wrongKey);
  });

  it('ENC-01: checks the key commitment before it decrypts anything', async () => {
    const decrypt = vi.spyOn(crypto.subtle, 'decrypt');
    const file = await seal(await projectKey(2), PLACE, contentOfLength(10));
    expect(await open(await projectKey(1), PLACE, file)).toEqual(wrongKey);
    expect(decrypt).not.toHaveBeenCalled();
    expect((await open(await projectKey(2), PLACE, file)).ok).toBe(true);
    expect(decrypt).toHaveBeenCalledOnce();
  });

  it('ENC-01: calls a file damaged only when its authentication failed', async () => {
    const key = await projectKey(1);
    const file = await seal(key, PLACE, contentOfLength(10));
    const decrypt = vi.spyOn(crypto.subtle, 'decrypt');
    // The class of another realm, as happy-dom has it.
    decrypt.mockRejectedValueOnce(Object.assign(new Error('refused'), { name: 'OperationError' }));
    expect(await open(key, PLACE, file)).toEqual(damaged);
    decrypt.mockRejectedValueOnce(new TypeError('a bug'));
    await expect(open(key, PLACE, file)).rejects.toThrow('a bug');
  });

  it('ENC-01: refuses a file under every other project, kind and name', async () => {
    const key = await projectKey(1);
    const file = await seal(key, PLACE, contentOfLength(10));
    const others: FilePlace[] = [
      { ...PLACE, projectId: 'prj-0000tesu' },
      { ...PLACE, kind: 'snapshot' },
      { ...PLACE, name: 'sync/dev-0000test/1-2.loro' },
      // The same characters, cut at another place: the lengths keep the three apart.
      { ...PLACE, projectId: `${PLACE.projectId}u`, kind: 'pdate' as FilePlace['kind'] },
      // Names that no file can have been written under.
      { ...PLACE, name: '' },
      { ...PLACE, name: 'sync/dev-0000test/ä.loro' },
      { ...PLACE, name: 'x'.repeat(256) },
    ];
    for (const place of others) expect(await open(key, place, file)).toEqual(damaged);
    expect((await open(key, PLACE, file)).ok).toBe(true);
  });

  it('ENC-01: refuses a header without content', async () => {
    const key = await projectKey(1);
    const { header, segments } = takeApart(await seal(key, PLACE, contentOfLength(10)));
    expect(await open(key, PLACE, header)).toEqual(damaged);
    const tagOnly = segments.map((segment) => segment.slice(-16));
    expect(await open(key, PLACE, putTogether({ header, segments: tagOnly }))).toEqual(damaged);
  });

  it('ENC-01: refuses genuine segments whose length or padding this format does not write', async () => {
    const key = await projectKey(1);
    const length = (value: number): number[] => [0, 0, 0, 0, 0, 0, 0, value];
    // 8 bytes of length, 9 of content: 17 bytes, which Padmé pads to 18.
    const genuine = [...length(9), 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
    expect(await open(key, PLACE, await sealPlaintext(genuine))).toEqual({
      ok: true,
      value: Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8, 9),
    });
    const others = {
      'a longer content than there is': [...length(11), ...genuine.slice(8)],
      'a length beyond every buffer': [...Array<number>(8).fill(255), ...genuine.slice(8)],
      'a shorter content than the padding hides': [...length(1), 1, ...Array<number>(9).fill(0)],
      'padding that is not zero': [...genuine.slice(0, -1), 1],
      'too much padding': [...genuine, 0, 0],
      'no room for the length': [0, 0, 0, 0],
    };
    for (const [name, plaintext] of Object.entries(others)) {
      expect(await open(key, PLACE, await sealPlaintext(plaintext)), name).toEqual(damaged);
    }

    // A whole segment that ends the content, and behind it a last one without any.
    const full = Uint8Array.of(0, 0, 0, 0, 0, 0, 0xff, 0xf8, ...contentOfLength(65_528));
    expect((await open(key, PLACE, await sealPlaintext(full))).ok).toBe(true);
    expect(await open(key, PLACE, await sealPlaintext(full, []))).toEqual(damaged);

    /** Genuine segments around any plaintexts, as only someone with the key could write them. */
    async function sealPlaintext(...plaintexts: readonly ArrayLike<number>[]): Promise<Bytes> {
      const { header } = takeApart(await seal(key, PLACE, new Uint8Array(0)));
      const places = [PLACE.projectId, PLACE.kind, PLACE.name].flatMap((text) => [
        0,
        text.length,
        ...new TextEncoder().encode(text),
      ]);
      const aes = await fileKey(key, header.slice(10, 42), 'encrypt');
      const segments: Bytes[] = [];
      for (const [index, plaintext] of plaintexts.entries()) {
        const last = index === plaintexts.length - 1 ? 1 : 0;
        const sealed = await crypto.subtle.encrypt(
          {
            name: 'AES-GCM',
            iv: Uint8Array.of(...header.slice(42, 49), 0, 0, 0, index, last),
            additionalData: Uint8Array.of(...header, ...places),
          },
          aes,
          Uint8Array.from(plaintext),
        );
        segments.push(new Uint8Array(sealed));
      }
      return putTogether({ header, segments });
    }
  });
});

describe('writing a file', () => {
  it('ENC-01: the same content never gives the same file', async () => {
    const key = await projectKey(1);
    const content = contentOfLength(1_000);
    const [first, second] = await Promise.all([
      seal(key, PLACE, content),
      seal(key, PLACE, content),
    ]);
    expect(toHex(first.slice(HEADER_BYTES))).not.toBe(toHex(second.slice(HEADER_BYTES)));
  });

  it('ENC-01: every byte of salt and nonce prefix is random', () => {
    const seen = Array.from({ length: 39 }, () => new Set<number>());
    for (let file = 0; file < 1_000; file += 1) {
      const { salt, noncePrefix } = freshRandomness();
      [...salt, ...noncePrefix].forEach((byte, index) => seen[index]?.add(byte));
    }
    // About 251 of the 256 values turn up in 1,000 draws.
    for (const values of seen) expect(values.size).toBeGreaterThan(200);
  });

  it('ENC-01: the salt cannot be chosen from outside the package', () => {
    expect(Object.values(api)).not.toContain(sealWith);
  });

  it('ENC-01: a change of the content after the call does not reach the file', async () => {
    const key = await projectKey(1);
    const content = contentOfLength(200_000);
    const before = content.slice();
    const sealing = seal(key, PLACE, content);
    content.fill(0);
    const opened = await open(key, PLACE, await sealing);
    expect(opened.ok && sameBytes(opened.value, before)).toBe(true);
  });

  it('ENC-01: refuses to write under a name that another system could spell differently', async () => {
    const key = await projectKey(1);
    for (const name of ['', 'ä.pdf', 'a:b', 'a b', 'a\n', 'a\u0000', '\uD800', 'x'.repeat(256)]) {
      await expect(seal(key, { ...PLACE, name }, new Uint8Array(1))).rejects.toThrow(TypeError);
      await expect(seal(key, { ...PLACE, projectId: name }, new Uint8Array(1))).rejects.toThrow(
        TypeError,
      );
    }
  });
});
