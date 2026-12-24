// The known-answer tests, for Node and for every browser engine: each brings its own Web Crypto.
import { describe, expect, it } from 'vitest';
import { open, sealWith } from '../envelope.ts';
import { passphraseBytes } from '../passphrase.ts';
import { importProjectKey } from '../project-key.ts';
import { sameBytes } from './files.ts';
import {
  AES_256_GCM,
  contentOf,
  hex,
  HKDF_SHA_256,
  HMAC_SHA_256,
  PASSPHRASES,
  SUITE_1,
  toHex,
} from './vectors.ts';

const { subtle } = crypto;

export function knownAnswerTests(): void {
  describe('Web Crypto of this engine', () => {
    it('ENC-01: encrypts and decrypts the AES-256-GCM vectors of Wycheproof', async () => {
      expect(AES_256_GCM).toHaveLength(66);
      expect(AES_256_GCM.some(({ result }) => result === 'invalid')).toBe(true);
      for (const { key, iv, aad, msg, ct, tag, result, tcId } of AES_256_GCM) {
        const algorithm = {
          name: 'AES-GCM',
          iv: hex(iv),
          additionalData: hex(aad),
          tagLength: 128,
        };
        const aes = await subtle.importKey('raw', hex(key), 'AES-GCM', false, [
          'encrypt',
          'decrypt',
        ]);
        const opened = subtle.decrypt(algorithm, aes, hex(ct + tag));
        if (result === 'invalid') {
          await expect(opened, `vector ${String(tcId)}`).rejects.toMatchObject({
            name: 'OperationError',
          });
          continue;
        }
        expect(toHex(await opened), `vector ${String(tcId)}`).toBe(msg);
        const sealed = await subtle.encrypt(algorithm, aes, hex(msg));
        expect(toHex(sealed), `vector ${String(tcId)}`).toBe(ct + tag);
      }
    });

    it.each(HKDF_SHA_256)(
      'ENC-01: derives the HKDF-SHA-256 vector $name of RFC 5869',
      async (v) => {
        const ikm = await subtle.importKey('raw', hex(v.ikm), 'HKDF', false, ['deriveBits']);
        const okm = await subtle.deriveBits(
          { name: 'HKDF', hash: 'SHA-256', salt: hex(v.salt), info: hex(v.info) },
          ikm,
          v.okm.length * 4,
        );
        expect(toHex(okm)).toBe(v.okm);
      },
    );

    it.each(HMAC_SHA_256)('ENC-01: signs the HMAC-SHA-256 vector $name of RFC 4231', async (v) => {
      const hmac = { name: 'HMAC', hash: 'SHA-256' };
      const key = await subtle.importKey('raw', hex(v.key), hmac, false, ['sign']);
      const mac = await subtle.sign('HMAC', key, hex(v.data));
      expect(toHex(mac).slice(0, v.mac.length)).toBe(v.mac);
    });
  });

  describe('suite 1', () => {
    it.each(SUITE_1)('ENC-01: writes and opens the fixed vector: $comment', async (vector) => {
      const key = await importProjectKey(hex(vector.projectKey), vector.epoch);
      const randomness = { salt: hex(vector.salt), noncePrefix: hex(vector.noncePrefix) };
      const file = await sealWith(randomness, key, vector, contentOf(vector));

      expect(toHex(file.slice(49, 81))).toBe(vector.commitment);
      expect(file).toHaveLength(vector.fileLength);
      if (vector.file !== undefined) expect(toHex(file)).toBe(vector.file);
      expect(toHex(await subtle.digest('SHA-256', file))).toBe(vector.fileSha256);

      const opened = await open(key, vector, file);
      expect(opened.ok && sameBytes(opened.value, contentOf(vector))).toBe(true);
    });
  });

  describe('a typed passphrase', () => {
    it.each(PASSPHRASES)('ENC-02: gives the bytes of the fixed vector: $comment', (vector) => {
      expect(toHex(passphraseBytes(vector.typed))).toBe(vector.utf8);
    });
  });
}
