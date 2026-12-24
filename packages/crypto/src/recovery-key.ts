// The recovery key as the user keeps it (docs/tech/encryption.md#recovery-key).
import type { WrappingUse } from './argon2id-protocol.ts';
import { join, utf8 } from './bytes.ts';
import { type Bytes, failure, type Result, success } from './result.ts';

export const RECOVERY_KEY_BYTES = 32;
const CHECKSUM_BYTES = 3;

/** Crockford's base32: no I, L, O and U, which are easily misread or spell something. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const WHOLE_TEXT = /^[0-9A-HJKMNP-TV-Z]{56}$/u;

/** A character is missing, too many or wrong. No key was tried with it. */
export interface MistypedRecoveryKey {
  readonly code: 'mistyped-recovery-key';
}

/** The key with its checksum, in groups of four. */
export async function recoveryKeyText(raw: Bytes): Promise<string> {
  if (raw.length !== RECOVERY_KEY_BYTES) throw new RangeError('A recovery key has 32 bytes.');
  const checked = join(raw, await checksum(raw));
  const text = toBase32(checked);
  checked.fill(0);
  return text.replace(/.{4}(?=.)/gu, '$&-');
}

/** Reads what someone typed or pasted. The caller overwrites the bytes after use. */
export async function parseRecoveryKey(typed: string): Promise<Result<Bytes, MistypedRecoveryKey>> {
  const text = typed
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[\p{White_Space}\p{Cf}\p{Pd}\u2212]/gu, '')
    .replace(/[IL]/gu, '1')
    .replace(/O/gu, '0');
  if (!WHOLE_TEXT.test(text)) return failure({ code: 'mistyped-recovery-key' });
  const checked = fromBase32(text);
  // A view, so that the key is in one place only.
  const raw = checked.subarray(0, RECOVERY_KEY_BYTES);
  let genuine = false;
  try {
    const expected = await checksum(raw);
    const typedSum = checked.subarray(RECOVERY_KEY_BYTES);
    genuine = expected.reduce((found, byte, at) => found | (byte ^ (typedSum[at] ?? 0)), 0) === 0;
  } finally {
    checked.fill(0, genuine ? RECOVERY_KEY_BYTES : 0);
  }
  return genuine ? success(raw) : failure({ code: 'mistyped-recovery-key' });
}

/** The key that wraps the project key. Leaves `raw` to its caller. */
export async function recoveryWrappingKey(
  raw: Bytes,
  uses: readonly WrappingUse[],
): Promise<CryptoKey> {
  const hkdf = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: utf8('SCHL/1/recovery-key'),
    },
    hkdf,
    { name: 'AES-GCM', length: 256 },
    false,
    uses,
  );
}

async function checksum(raw: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', raw)).slice(0, CHECKSUM_BYTES);
}

/** Eight characters for five bytes; the 35 bytes here leave no rest. */
function toBase32(bytes: Bytes): string {
  let text = '';
  let pending = 0;
  let bits = 0;
  for (const byte of bytes) {
    pending = (pending << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      text += ALPHABET.charAt((pending >> bits) & 31);
    }
    pending &= (1 << bits) - 1;
  }
  return text;
}

/** Only for text of the alphabet. */
function fromBase32(text: string): Bytes {
  const bytes = new Uint8Array((text.length * 5) / 8);
  let at = 0;
  let pending = 0;
  let bits = 0;
  for (const char of text) {
    pending = (pending << 5) | ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[at] = pending >> bits;
      at += 1;
      pending &= (1 << bits) - 1;
    }
  }
  return bytes;
}
