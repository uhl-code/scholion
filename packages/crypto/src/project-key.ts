// The project key and the keys that follow from it (docs/tech/encryption.md#file-format-suite-1).
import { utf8 } from './bytes.ts';
import { MAX_EPOCH } from './header.ts';
import type { Bytes } from './result.ts';

export const PROJECT_KEY_BYTES = 32;

const FILE_KEY_INFO = utf8('SCHL/1/file-key');

/**
 * An unlocked project key. No script can read the key itself, but one that holds this object can
 * derive the keys of the project's files in a readable form. So it stays in the storage worker: it
 * never reaches the page, nor storage.
 */
export interface ProjectKey {
  /** 0 for the project's first key, one more after each re-keying. */
  readonly epoch: number;
  readonly hkdf: CryptoKey;
  readonly commitment: CryptoKey;
}

/** Takes over the 32 bytes of a project key: `raw` holds zeros afterwards, also after a failure. */
export async function importProjectKey(raw: Bytes, epoch: number): Promise<ProjectKey> {
  try {
    if (raw.length !== PROJECT_KEY_BYTES) {
      throw new RangeError(`A project key has ${String(PROJECT_KEY_BYTES)} bytes.`);
    }
    const hkdf = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']);
    return await projectKeyFrom(hkdf, epoch);
  } finally {
    raw.fill(0);
  }
}

/** A project key that never was in readable bytes here, because it was unwrapped as `hkdf`. */
export async function projectKeyFrom(hkdf: CryptoKey, epoch: number): Promise<ProjectKey> {
  if (!Number.isInteger(epoch) || epoch < 0 || epoch > MAX_EPOCH) {
    throw new RangeError('A key epoch is a whole number of 32 bits.');
  }
  const commitment = await macKey(hkdf, 'SCHL/1/key-commitment', ['sign', 'verify']);
  return { epoch, hkdf, commitment };
}

/** The subkey for HMAC-SHA-256 that has this info string (docs/tech/encryption.md). */
export function macKey(
  hkdf: CryptoKey,
  info:
    | 'SCHL/1/key-commitment'
    | 'SCHL/1/key-identifier'
    | 'SCHL/1/attachment-name'
    | 'SCHL/1/key-file',
  usages: readonly ('sign' | 'verify')[],
): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(info) },
    hkdf,
    // Without a length, Web Crypto derives 64 bytes.
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    usages,
  );
}

/** The key of one file, which its random salt makes a key of its own. */
export function fileKey(
  key: ProjectKey,
  salt: Bytes,
  usage: 'encrypt' | 'decrypt',
): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: FILE_KEY_INFO },
    key.hkdf,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage],
  );
}
