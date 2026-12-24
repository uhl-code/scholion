// What the Argon2id worker and its owner say to each other: one request, one answer, then the
// owner ends the worker.
import type { Argon2idParameters } from './argon2id-parameters.ts';
import type { Bytes } from './result.ts';

/** What a key from a passphrase may do: it wraps and unwraps a project key, nothing else. */
export type WrappingUse = 'encrypt' | 'decrypt' | 'unwrapKey';

export interface DerivationRequest {
  /** Moved to the worker, not copied, and overwritten there. */
  readonly passphrase: Bytes;
  readonly parameters: Argon2idParameters;
  readonly uses: readonly WrappingUse[];
}

export type DerivationAnswer =
  | {
      /** AES-256-GCM, non-extractable: the bytes of the key never leave the worker. */
      readonly key: CryptoKey;
      readonly deriveMs: number;
    }
  | { readonly error: string };
