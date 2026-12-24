// The real Argon2id worker in each engine.
import { describe, expect, it } from 'vitest';
import type { Argon2idParameters } from './argon2id-parameters.ts';
// Only the worker needs this file; imported here, Vite finds hash-wasm before the tests start
// instead of reloading the page in the middle of one.
import './argon2id.ts';
import type { DerivationRequest } from './argon2id-protocol.ts';
import { type DerivationWorker, newParameters, passphraseKey } from './passphrase-key.ts';
import { startArgon2idWorker } from './testing/argon2id-worker.ts';
import type { OuterRequest } from './testing/outer-worker.ts';
import { ARGON2ID, hex, toHex } from './testing/vectors.ts';

const { subtle } = crypto;
const GCM = { name: 'AES-GCM', iv: new Uint8Array(12) };
/** Many passes take their time on a loaded machine; Node derives them all (argon2id.test.ts). */
const QUICK = ARGON2ID.filter(({ passes }) => passes < 10);

/** What the key of a vector makes of one zero byte: enough to tell whether another key is it. */
async function sealedWith(keyInHex: string): Promise<string> {
  const key = await subtle.importKey('raw', hex(keyInHex), 'AES-GCM', false, ['encrypt']);
  return toHex(await subtle.encrypt(GCM, key, new Uint8Array(1)));
}

const parametersOf = ({ salt, ...work }: (typeof ARGON2ID)[number]): Argon2idParameters => ({
  ...work,
  salt: hex(salt),
});

describe('the Argon2id worker', () => {
  it.each(QUICK)(
    'ENC-01: derives the key that OpenSSL derives, and nobody can read it: $comment',
    async (vector) => {
      const derived = await passphraseKey(startArgon2idWorker, vector.typed, parametersOf(vector), [
        'encrypt',
      ]);
      if (!derived.ok) throw new Error(JSON.stringify(derived.error));
      const key = derived.value;
      expect(toHex(await subtle.encrypt(GCM, key, new Uint8Array(1)))).toBe(
        await sealedWith(vector.key),
      );
      expect(key.extractable).toBe(false);
      expect(key.usages).toEqual(['encrypt']);
      await expect(subtle.exportKey('raw', key)).rejects.toThrow();
    },
    30_000,
  );

  it('ENC-01: hands out the key to a worker that started it, as the storage worker will', async () => {
    const [vector] = QUICK;
    if (vector === undefined) throw new Error('No vector.');
    const outer = new Worker(new URL('./testing/outer-worker.ts', import.meta.url), {
      type: 'module',
    });
    try {
      const answer = await new Promise<unknown>((resolve, reject) => {
        outer.addEventListener('message', ({ data }: MessageEvent<unknown>) => {
          resolve(data);
        });
        outer.addEventListener('error', ({ message }) => {
          reject(new Error(message));
        });
        const request: OuterRequest = {
          passphrase: vector.typed,
          parameters: parametersOf(vector),
        };
        outer.postMessage(request);
      });
      expect(answer).toBeInstanceOf(ArrayBuffer);
      expect(toHex(answer as ArrayBuffer)).toBe(await sealedWith(vector.key));
    } finally {
      outer.terminate();
    }
  }, 30_000);

  it('ENC-01: calibrates this device and moves the passphrase instead of copying it', async () => {
    let moved: DerivationRequest | undefined;
    const start = (): DerivationWorker => {
      const worker = startArgon2idWorker();
      return {
        postMessage: (request, transfer) => {
          worker.postMessage(request, transfer);
          moved = request;
        },
        addEventListener: (type, listener) => {
          worker.addEventListener(type, listener);
        },
        terminate: () => {
          worker.terminate();
        },
      };
    };
    const parameters = await newParameters(start);
    expect(parameters).toMatchObject({ ok: true, value: { memoryKiB: 65_536, lanes: 1 } });
    const passes = parameters.ok ? parameters.value.passes : 0;
    expect(passes >= 3 && passes <= 10).toBe(true);
    expect(moved?.passphrase.byteLength).toBe(0);
  }, 30_000);

  it('ENC-01: reports a derivation that fails in the worker', async () => {
    // Web Crypto refuses a use that AES-GCM does not have.
    const wrong = ['sign'] as unknown as readonly ['encrypt'];
    const [vector] = QUICK;
    if (vector === undefined) throw new Error('No vector.');
    const derived = await passphraseKey(
      startArgon2idWorker,
      vector.typed,
      parametersOf(vector),
      wrong,
    );
    expect(derived).toMatchObject({ ok: false, error: { code: 'derivation-failed' } });
  }, 30_000);
});
