// The known-answer tests, for Node and for every browser engine: each brings its own Web Crypto.
import { describe, expect, it } from 'vitest';
import { open, sealWith } from '../envelope.ts';
import { readKeyFile, signKeyFile, wrap } from '../key-file.ts';
import { attachmentName, keyFileName } from '../names.ts';
import { passphraseBytes } from '../passphrase.ts';
import { importProjectKey } from '../project-key.ts';
import { recoveryWrappingKey } from '../recovery-key.ts';
import { unlock } from '../unlock.ts';
import { sameBytes } from './files.ts';
import {
  AES_256_GCM,
  contentOf,
  hex,
  HKDF_SHA_256,
  HMAC_SHA_256,
  KEY_FILES,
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

  describe('a key file', () => {
    it.each(KEY_FILES)('ENC-02: opens with the recovery key: $comment', async (vector) => {
      const { projectId, recoveryKeyText, keyIdentifier, attachment, keyFile } = vector;
      const read = readKeyFile(new TextEncoder().encode(JSON.stringify(keyFile.content)));
      if (!read.ok) throw new Error(read.error.code);
      const noWorker = (): never => {
        throw new Error('A recovery key needs no Argon2id.');
      };
      const known = { identifier: keyIdentifier, copy: undefined };
      const secret = { recoveryKey: recoveryKeyText };
      const unlocked = await unlock(noWorker, { projectId, known }, read.value, secret);
      if (!unlocked.ok) throw new Error(unlocked.error.code);
      const { key, notice } = unlocked.value;
      expect(notice).toBeUndefined();
      expect(unlocked.value.keyFile).toEqual(keyFile.content);
      expect(await keyFileName(key, projectId)).toBe(keyFile.name);
      const sha256 = new Uint8Array(await subtle.digest('SHA-256', hex(attachment.content)));
      expect(await attachmentName(key, sha256)).toBe(attachment.name);
    });

    it.each(KEY_FILES)('ENC-01: is written as in the fixed vector: $comment', async (vector) => {
      const { projectId, keyFile } = vector;
      const { epoch, passphrase, recoveryKey } = keyFile.content;
      const raw = hex(vector.projectKey);
      const { memoryKiB, passes, lanes, salt, ...wrapped } = passphrase;
      const argon2id = { memoryKiB, passes, lanes, salt: hex(salt) };
      const stretched = hex(vector.passphraseKey);
      const wrapping = await subtle.importKey('raw', stretched, 'AES-GCM', false, ['encrypt']);
      const place = { projectId, epoch, revision: passphrase.revision, argon2id };
      expect(await wrap(wrapping, place, raw, hex(passphrase.nonce))).toEqual(wrapped);
      const recovery = await recoveryWrappingKey(hex(vector.recoveryKey), ['encrypt']);
      const other = { ...place, revision: recoveryKey.revision, argon2id: undefined };
      expect(await wrap(recovery, other, raw, hex(recoveryKey.nonce))).toEqual(recoveryKey);
      const key = await importProjectKey(raw, epoch);
      expect(await signKeyFile(key, projectId, { passphrase, recoveryKey })).toEqual(
        keyFile.content,
      );
    });
  });

  describe('a typed passphrase', () => {
    it.each(PASSPHRASES)('ENC-02: gives the bytes of the fixed vector: $comment', (vector) => {
      expect(toHex(passphraseBytes(vector.typed))).toBe(vector.utf8);
    });
  });
}
