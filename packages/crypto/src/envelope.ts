// Encrypts and decrypts one file (docs/tech/encryption.md#file-format-suite-1): AES-256-GCM in the
// STREAM construction. The format is fixed; any change is a new suite (ADR-0012).
import {
  ENCRYPTED_HEADER_BYTES,
  type HeaderError,
  NONCE_PREFIX_BYTES,
  readHeader,
  SALT_BYTES,
  writeCommitment,
  writeHeaderStart,
} from './header.ts';
import { paddedLength } from './padding.ts';
import { fileKey, type ProjectKey } from './project-key.ts';
import { type Bytes, failure, type Result, success } from './result.ts';

const SEGMENT_BYTES = 65_536;
const TAG_BYTES = 16;
const SEALED_SEGMENT_BYTES = SEGMENT_BYTES + TAG_BYTES;
/** The content length in front of the content. */
const LENGTH_BYTES = 8;
/** Segments at work at the same time: 1 MiB, so that a large file does not take its size again. */
const BATCH = 16;

export type FileKind =
  'update' | 'snapshot' | 'attachment' | 'change-set' | 'mirror-map' | 'search-index';

/** Where a file belongs. It opens only there. */
export interface FilePlace {
  /** 1 to 255 ASCII letters, digits, ".", "_", "-" and "/"; the same holds for `name`. */
  readonly projectId: string;
  readonly kind: FileKind;
  /** The path inside `.scholion/` with "/" between its parts. */
  readonly name: string;
}

export type OpenError =
  | HeaderError
  /** A plain file. In an encrypted project it is not the project's own: never read it instead. */
  | { readonly code: 'not-encrypted' }
  /** Claims an older or newer key of the project; nothing has authenticated that yet. */
  | { readonly code: 'other-key-epoch'; readonly epoch: number }
  /** Written with another project key, or the header was changed; nothing can tell which. */
  | { readonly code: 'wrong-key' }
  /** The content was changed or cut off, or the file belongs to another place. */
  | { readonly code: 'damaged' };

/** The random part of a header. */
export interface FileRandomness {
  readonly salt: Bytes;
  readonly noncePrefix: Bytes;
}

export function freshRandomness(): FileRandomness {
  const random = crypto.getRandomValues(new Uint8Array(SALT_BYTES + NONCE_PREFIX_BYTES));
  return { salt: random.slice(0, SALT_BYTES), noncePrefix: random.slice(SALT_BYTES) };
}

/** Encrypts `content` into a file for one place. Reads all of `content` before it returns. */
export function seal(key: ProjectKey, place: FilePlace, content: Bytes): Promise<Bytes> {
  return sealWith(freshRandomness(), key, place, content);
}

/**
 * {@link seal} with a given salt, for the fixed test vectors only: two files with the same salt and
 * nonce prefix give their contents away. The package does not export it.
 */
export async function sealWith(
  { salt, noncePrefix }: FileRandomness,
  key: ProjectKey,
  place: FilePlace,
  content: Bytes,
): Promise<Bytes> {
  const placeBytes = encodePlace(place);
  if (placeBytes === undefined) {
    throw new TypeError(
      'A project ID or file name is empty, too long or has a character that is not allowed.',
    );
  }
  const plaintextLength = paddedLength(LENGTH_BYTES + content.length);
  const segments = Math.ceil(plaintextLength / SEGMENT_BYTES);
  const file = new Uint8Array(ENCRYPTED_HEADER_BYTES + plaintextLength + segments * TAG_BYTES);
  // Every segment is laid out where its ciphertext replaces it, before the first `await`: no second
  // copy of a large file, and what the caller does to `content` later changes nothing.
  layOut(content, file.subarray(ENCRYPTED_HEADER_BYTES));

  const committed = writeHeaderStart(file, { epoch: key.epoch, salt, noncePrefix });
  const commitment = await crypto.subtle.sign('HMAC', key.commitment, committed);
  writeCommitment(file, new Uint8Array(commitment));

  const additionalData = join(file.subarray(0, ENCRYPTED_HEADER_BYTES), placeBytes);
  const aes = await fileKey(key, salt, 'encrypt');
  await inBatches(segments, async (index) => {
    const start = ENCRYPTED_HEADER_BYTES + index * SEALED_SEGMENT_BYTES;
    const end = Math.min(start + SEGMENT_BYTES, file.length - TAG_BYTES);
    const iv = nonce(noncePrefix, index, index === segments - 1);
    const sealed = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData, tagLength: TAG_BYTES * 8 },
      aes,
      file.subarray(start, end),
    );
    file.set(new Uint8Array(sealed), start);
  });
  return file;
}

/**
 * Decrypts a file from one place. Nothing of its content is returned unless all of it is genuine.
 * The content is a view on a slightly larger buffer.
 */
export async function open(
  key: ProjectKey,
  place: FilePlace,
  file: Bytes,
): Promise<Result<Bytes, OpenError>> {
  const read = readHeader(file);
  if (!read.ok) return read;
  const header = read.value;
  if (header.suite === 0) return failure({ code: 'not-encrypted' });
  if (header.epoch !== key.epoch) {
    return failure({ code: 'other-key-epoch', epoch: header.epoch });
  }
  // `verify` compares in constant time.
  const { committed, commitment, salt, noncePrefix } = header;
  if (!(await crypto.subtle.verify('HMAC', key.commitment, commitment, committed))) {
    return failure({ code: 'wrong-key' });
  }

  const placeBytes = encodePlace(place);
  const sealed = file.subarray(ENCRYPTED_HEADER_BYTES);
  const segments = Math.ceil(sealed.length / SEALED_SEGMENT_BYTES);
  const lastSegment = sealed.length - (segments - 1) * SEALED_SEGMENT_BYTES;
  if (placeBytes === undefined || segments === 0 || lastSegment <= TAG_BYTES) {
    return failure({ code: 'damaged' });
  }
  const additionalData = join(committed, commitment, placeBytes);
  const aes = await fileKey(key, salt, 'decrypt');
  const plaintext = new Uint8Array(sealed.length - segments * TAG_BYTES);
  try {
    await inBatches(segments, async (index) => {
      const start = index * SEALED_SEGMENT_BYTES;
      const iv = nonce(noncePrefix, index, index === segments - 1);
      const opened = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv, additionalData, tagLength: TAG_BYTES * 8 },
        aes,
        sealed.subarray(start, start + SEALED_SEGMENT_BYTES),
      );
      plaintext.set(new Uint8Array(opened), index * SEGMENT_BYTES);
    });
  } catch (error) {
    if (isRefusal(error)) return failure({ code: 'damaged' });
    throw error;
  }
  const content = withoutPadding(plaintext);
  return content === undefined ? failure({ code: 'damaged' }) : success(content);
}

/** Writes content length, content and zeros as segments with room for a tag behind each. */
function layOut(content: Bytes, sealed: Bytes): void {
  new DataView(sealed.buffer, sealed.byteOffset).setBigUint64(0, BigInt(content.length));
  let taken = 0;
  for (let start = 0; taken < content.length; start += SEALED_SEGMENT_BYTES) {
    const at = start === 0 ? LENGTH_BYTES : start;
    const part = content.subarray(taken, taken + SEGMENT_BYTES - (at - start));
    sealed.set(part, at);
    taken += part.length;
  }
}

/** Undefined for padding that {@link sealWith} would not have written. */
function withoutPadding(plaintext: Bytes): Bytes | undefined {
  if (plaintext.length < LENGTH_BYTES) return undefined;
  const end = LENGTH_BYTES + Number(new DataView(plaintext.buffer).getBigUint64(0));
  // Refuses a length beyond the plaintext as well, since padding never shortens.
  if (paddedLength(end) !== plaintext.length) return undefined;
  for (let index = end; index < plaintext.length; index += 1) {
    if (plaintext[index] !== 0) return undefined;
  }
  return plaintext.subarray(LENGTH_BYTES, end);
}

/** Undefined for a place that no file can have been written for. */
function encodePlace({ projectId, kind, name }: FilePlace): Bytes | undefined {
  const parts: number[] = [];
  for (const text of [projectId, kind, name]) {
    if (!/^[\w./-]{1,255}$/u.test(text)) return undefined;
    parts.push(text.length >> 8, text.length & 0xff);
    for (let index = 0; index < text.length; index += 1) parts.push(text.charCodeAt(index));
  }
  return Uint8Array.from(parts);
}

/** The number cannot overflow: 2³² segments are 256 TiB, more than any buffer holds. */
function nonce(prefix: Bytes, index: number, last: boolean): Bytes {
  const bytes = new Uint8Array(NONCE_PREFIX_BYTES + 5);
  bytes.set(prefix);
  const view = new DataView(bytes.buffer);
  view.setUint32(NONCE_PREFIX_BYTES, index);
  view.setUint8(NONCE_PREFIX_BYTES + 4, last ? 1 : 0);
  return bytes;
}

async function inBatches(count: number, work: (index: number) => Promise<void>): Promise<void> {
  for (let start = 0; start < count; start += BATCH) {
    const size = Math.min(BATCH, count - start);
    await Promise.all(Array.from({ length: size }, (_, offset) => work(start + offset)));
  }
}

function join(...parts: readonly Bytes[]): Bytes {
  const joined = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }
  return joined;
}

/**
 * Web Crypto reports a failed authentication as an OperationError. Told by its name, because the
 * class can be that of another realm, as in happy-dom.
 */
function isRefusal(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'OperationError'
  );
}
