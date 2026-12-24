// The one use of hash-wasm (ADR-0012). Only the Argon2id worker runs this in the app: hash-wasm
// leaves traces of passphrase and key in its memory, which ending the worker frees.
import { argon2id } from 'hash-wasm';
import type { Argon2idParameters } from './argon2id-parameters.ts';
import type { Bytes } from './result.ts';

const KEY_BYTES = 32;

/** The caller has checked the parameters ({@link withinLimits}); hash-wasm has no upper limits. */
export async function stretch(
  passphrase: Bytes,
  { memoryKiB, passes, lanes, salt }: Argon2idParameters,
): Promise<Bytes> {
  const key = await argon2id({
    password: passphrase,
    salt,
    memorySize: memoryKiB,
    iterations: passes,
    parallelism: lanes,
    hashLength: KEY_BYTES,
    // By default the key would be a string, which nothing can overwrite.
    outputType: 'binary',
  });
  // hash-wasm copies it out of its memory; its types do not say so.
  return key as Bytes;
}
