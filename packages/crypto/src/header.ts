// The readable header of every data file (docs/tech/encryption.md#file-format-suite-1).
import { type Bytes, failure, type Result, success } from './result.ts';

const MAGIC = [0x53, 0x43, 0x48, 0x4c] as const; // "SCHL"
const FORMAT_VERSION = 1;

const VERSION_AT = 4;
const SUITE_AT = 5;
const EPOCH_AT = 6;
const SALT_AT = 10;
const NONCE_PREFIX_AT = 42;
const COMMITMENT_AT = 49;

/** Suite 0 ends here, and the content follows. */
const PLAIN_HEADER_BYTES = 6;
export const ENCRYPTED_HEADER_BYTES = 81;
export const SALT_BYTES = 32;
export const NONCE_PREFIX_BYTES = 7;
export const MAX_EPOCH = 0xffff_ffff;

/** The file is not encrypted. */
export interface PlainHeader {
  readonly suite: 0;
  /** Where the content starts. */
  readonly length: number;
}

export interface EncryptedHeader {
  readonly suite: 1;
  /** Which of the project's keys wrote the file: 0 for the first, one more after each re-keying. */
  readonly epoch: number;
  readonly salt: Bytes;
  readonly noncePrefix: Bytes;
  /** What the commitment authenticates: every byte in front of it. */
  readonly committed: Bytes;
  readonly commitment: Bytes;
}

export type FileHeader = PlainHeader | EncryptedHeader;

export type HeaderError =
  /** Not a data file of this app, or cut off inside its header. */
  | { readonly code: 'malformed' }
  /** Claims a newer version of the app; nothing has authenticated that yet. */
  | { readonly code: 'unsupported-version'; readonly version: number }
  | { readonly code: 'unsupported-suite'; readonly suite: number };

/** Reads the header without a key. Nothing in it is authenticated yet. */
export function readHeader(file: Bytes): Result<FileHeader, HeaderError> {
  const version = file[VERSION_AT];
  const suite = file[SUITE_AT];
  if (
    version === undefined ||
    suite === undefined ||
    MAGIC.some((byte, index) => file[index] !== byte)
  ) {
    return failure({ code: 'malformed' });
  }
  if (version !== FORMAT_VERSION) return failure({ code: 'unsupported-version', version });
  if (suite === 0) return success({ suite, length: PLAIN_HEADER_BYTES });
  if (suite !== 1) return failure({ code: 'unsupported-suite', suite });
  if (file.length < ENCRYPTED_HEADER_BYTES) return failure({ code: 'malformed' });
  return success({
    suite,
    epoch: view(file).getUint32(EPOCH_AT),
    salt: file.slice(SALT_AT, NONCE_PREFIX_AT),
    noncePrefix: file.slice(NONCE_PREFIX_AT, COMMITMENT_AT),
    committed: file.slice(0, COMMITMENT_AT),
    commitment: file.slice(COMMITMENT_AT, ENCRYPTED_HEADER_BYTES),
  });
}

/** The header of a file that is not encrypted; its content goes directly behind it. */
export function plainHeader(): Bytes {
  return Uint8Array.of(...MAGIC, FORMAT_VERSION, 0);
}

/**
 * Writes everything in front of the commitment to the start of `file` and returns those bytes, for
 * {@link writeCommitment} to follow.
 */
export function writeHeaderStart(
  file: Bytes,
  { epoch, salt, noncePrefix }: Pick<EncryptedHeader, 'epoch' | 'salt' | 'noncePrefix'>,
): Bytes {
  file.set([...MAGIC, FORMAT_VERSION, 1]);
  view(file).setUint32(EPOCH_AT, epoch);
  file.set(salt, SALT_AT);
  file.set(noncePrefix, NONCE_PREFIX_AT);
  return file.slice(0, COMMITMENT_AT);
}

export function writeCommitment(file: Bytes, commitment: Bytes): void {
  file.set(commitment, COMMITMENT_AT);
}

function view(bytes: Bytes): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
