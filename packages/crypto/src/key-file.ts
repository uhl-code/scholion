// The key file of a project key and its two entries (docs/tech/encryption.md#key-files).
import { z } from 'zod';
import { ARGON2ID_SALT_BYTES, type Argon2idParameters } from './argon2id-parameters.ts';
import { fromHex, isPlainName, join, lengthPrefixed, toHex, uint32, utf8 } from './bytes.ts';
import { MAX_EPOCH } from './header.ts';
import { macKey, PROJECT_KEY_BYTES, type ProjectKey, projectKeyFrom } from './project-key.ts';
import { isRefusal } from './refusal.ts';
import { type Bytes, failure, type Result, success } from './result.ts';

// Without this, zod tries `new Function` for each object it reads, which the app's content security
// policy forbids and reports.
z.config({ jitless: true });

const FORMAT = 'scholion-keys';
const FORMAT_VERSION = 1;
const MAX_FILE_BYTES = 65_536;
/** Firefox reads what is nested thousands of levels deep, but cannot write it again. */
const MAX_LEVELS = 32;
const WRAPPING_NONCE_BYTES = 12;
const TAG_BITS = 128;
const MAC_BYTES = 32;

const hexadecimal = (bytes: number): z.ZodString =>
  z.string().regex(new RegExp(`^[0-9a-f]{${String(2 * bytes)}}$`, 'u'));

const uint32Member = z.int().min(0).max(0xffff_ffff);

const WRAPPED = {
  revision: uint32Member.min(1),
  nonce: hexadecimal(WRAPPING_NONCE_BYTES),
  wrappedKey: hexadecimal(PROJECT_KEY_BYTES + TAG_BITS / 8),
};

/** Members of a newer version stay in the object, so that writing it again does not drop them. */
const KEY_FILE = z.looseObject({
  format: z.literal(FORMAT),
  formatVersion: z.literal(FORMAT_VERSION),
  epoch: z.int().min(0).max(MAX_EPOCH),
  // Whether the three numbers are within the limits, `withinLimits` says before each derivation.
  passphrase: z.looseObject({
    memoryKiB: uint32Member,
    passes: uint32Member,
    lanes: uint32Member,
    salt: hexadecimal(ARGON2ID_SALT_BYTES),
    ...WRAPPED,
  }),
  recoveryKey: z.looseObject(WRAPPED),
  mac: hexadecimal(MAC_BYTES),
});

const ANY_VERSION = z.looseObject({ format: z.literal(FORMAT), formatVersion: z.int().min(1) });

/** The content of a key file. Nothing in it is authenticated before an entry has opened. */
export type KeyFile = z.infer<typeof KEY_FILE>;
export type WrappedKey = Pick<KeyFile['recoveryKey'], 'revision' | 'nonce' | 'wrappedKey'>;
/** How an entry opens, by the name of its member. */
export type Method = 'passphrase' | 'recoveryKey';
export type Entries = Pick<KeyFile, Method>;

export type KeyFileError =
  /** Not a key file, or something in it is missing or wrong. */
  | { readonly code: 'malformed' }
  /** Claims a newer version of the app; nothing has authenticated that. */
  | { readonly code: 'unsupported-version'; readonly version: number };

export function readKeyFile(file: Bytes): Result<KeyFile, KeyFileError> {
  if (file.length > MAX_FILE_BYTES) return failure({ code: 'malformed' });
  let content: unknown;
  try {
    content = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(file));
  } catch {
    return failure({ code: 'malformed' });
  }
  const claimed = ANY_VERSION.safeParse(content);
  if (!claimed.success) return failure({ code: 'malformed' });
  const version = claimed.data.formatVersion;
  if (version !== FORMAT_VERSION) return failure({ code: 'unsupported-version', version });
  if (hasMoreLevels(content, MAX_LEVELS)) return failure({ code: 'malformed' });
  const keyFile = KEY_FILE.safeParse(content);
  return keyFile.success ? success(keyFile.data) : failure({ code: 'malformed' });
}

function hasMoreLevels(content: unknown, levels: number): boolean {
  if (typeof content !== 'object' || content === null) return false;
  return levels === 0 || Object.values(content).some((value) => hasMoreLevels(value, levels - 1));
}

/**
 * Without indentation, which could make a file with unknown members larger than a reader accepts.
 * Someone who fills the file up to the limit gets there still; then the old file has to stay.
 */
export function writeKeyFile(keyFile: KeyFile): Result<Bytes, { readonly code: 'too-large' }> {
  const file = utf8(`${JSON.stringify(keyFile)}\n`);
  return file.length > MAX_FILE_BYTES ? failure({ code: 'too-large' }) : success(file);
}

/**
 * Vouches for both entries: whoever calls this knows that each of them opens to `key`. Keeps the
 * members of `replaced` that this version does not know.
 */
export async function signKeyFile(
  key: ProjectKey,
  projectId: string,
  { passphrase, recoveryKey }: Entries,
  replaced?: KeyFile,
): Promise<KeyFile> {
  const { epoch } = key;
  const head = { ...replaced, format: FORMAT, formatVersion: FORMAT_VERSION, epoch } as const;
  const file = { ...head, passphrase, recoveryKey };
  const mac = await macKey(key.hkdf, 'SCHL/1/key-file', ['sign']);
  const signature = await crypto.subtle.sign('HMAC', mac, signed(projectId, epoch, file));
  return { ...file, mac: toHex(signature) };
}

/** Whether both entries are as someone with the project key wrote them, together. */
export async function hasGenuineMac(
  key: ProjectKey,
  projectId: string,
  keyFile: KeyFile,
): Promise<boolean> {
  const mac = await macKey(key.hkdf, 'SCHL/1/key-file', ['verify']);
  const data = signed(projectId, keyFile.epoch, keyFile);
  return crypto.subtle.verify('HMAC', mac, fromHex(keyFile.mac), data);
}

/**
 * Of two entries for the same method the one that counts, on every device the same: the higher
 * revision, or the greater wrapped key if two devices made the same revision.
 */
export function newer<Entry extends WrappedKey>(one: Entry, other: Entry): Entry {
  if (one.revision !== other.revision) return one.revision > other.revision ? one : other;
  return one.wrappedKey > other.wrappedKey ? one : other;
}

function signed(projectId: string, epoch: number, { passphrase, recoveryKey }: Entries): Bytes {
  const fields = (
    { revision, nonce, wrappedKey }: WrappedKey,
    argon2id: Argon2idParameters | undefined,
  ): Bytes[] => [
    associatedData({ projectId, epoch, revision, argon2id }),
    fromHex(nonce),
    fromHex(wrappedKey),
  ];
  return lengthPrefixed(
    ...fields(passphrase, argon2idOf(passphrase)),
    ...fields(recoveryKey, undefined),
  );
}

export function argon2idOf(passphrase: KeyFile['passphrase']): Argon2idParameters {
  const { memoryKiB, passes, lanes, salt } = passphrase;
  return { memoryKiB, passes, lanes, salt: fromHex(salt) };
}

/** What an entry belongs to. It opens only there. */
export interface Binding {
  readonly projectId: string;
  readonly epoch: number;
  /** Which version of its entry this is, from 1. */
  readonly revision: number;
  /** The parameters of the passphrase's entry; undefined for that of the recovery key. */
  readonly argon2id: Argon2idParameters | undefined;
}

/** Encrypts the 32 bytes of a project key; `nonce` is given for the fixed test vectors only. */
export async function wrap(
  wrappingKey: CryptoKey,
  binding: Binding,
  raw: Bytes,
  nonce: Bytes = crypto.getRandomValues(new Uint8Array(WRAPPING_NONCE_BYTES)),
): Promise<WrappedKey> {
  if (!isPlainName(binding.projectId)) {
    throw new TypeError('A project ID is empty, too long or has a character that is not allowed.');
  }
  const wrapped = await crypto.subtle.encrypt(algorithm(binding, nonce), wrappingKey, raw);
  return { revision: binding.revision, nonce: toHex(nonce), wrappedKey: toHex(wrapped) };
}

/** The project key, whose bytes no script sees; undefined if this key or binding is not the one. */
export function unwrap(
  wrappingKey: CryptoKey,
  binding: Binding,
  { nonce, wrappedKey }: Pick<WrappedKey, 'nonce' | 'wrappedKey'>,
): Promise<ProjectKey | undefined> {
  return ifGenuine(binding, async () => {
    const hkdf = await crypto.subtle.unwrapKey(
      'raw',
      fromHex(wrappedKey),
      wrappingKey,
      algorithm(binding, fromHex(nonce)),
      'HKDF',
      false,
      ['deriveKey'],
    );
    return projectKeyFrom(hkdf, binding.epoch);
  });
}

/** Like {@link unwrap}, but in bytes, to wrap them anew. The caller overwrites them. */
export function reveal(
  wrappingKey: CryptoKey,
  binding: Binding,
  { nonce, wrappedKey }: Pick<WrappedKey, 'nonce' | 'wrappedKey'>,
): Promise<Bytes | undefined> {
  return ifGenuine(binding, async () => {
    const from = algorithm(binding, fromHex(nonce));
    return new Uint8Array(await crypto.subtle.decrypt(from, wrappingKey, fromHex(wrappedKey)));
  });
}

/** The DOM's AesGcmParams, a name that Node's types do not have; scripts/ checks this file too. */
interface GcmParameters {
  readonly name: 'AES-GCM';
  readonly iv: Bytes;
  readonly additionalData: Bytes;
  readonly tagLength: number;
}

function algorithm(binding: Binding, iv: Bytes): GcmParameters {
  return {
    name: 'AES-GCM',
    iv,
    additionalData: associatedData(binding),
    tagLength: TAG_BITS,
  };
}

function associatedData({ projectId, epoch, revision, argon2id }: Binding): Bytes {
  return lengthPrefixed(
    utf8('SCHL/1/wrapped-key'),
    utf8(projectId),
    uint32(epoch),
    utf8(argon2id === undefined ? 'recovery-key' : 'passphrase'),
    uint32(revision),
    argon2id === undefined
      ? new Uint8Array(0)
      : join(
          uint32(argon2id.memoryKiB),
          uint32(argon2id.passes),
          uint32(argon2id.lanes),
          argon2id.salt,
        ),
  );
}

/** Undefined if `work` meets something that was wrapped with another key or for another place. */
async function ifGenuine<Value>(
  { projectId }: Binding,
  work: () => Promise<Value>,
): Promise<Value | undefined> {
  if (!isPlainName(projectId)) return undefined;
  try {
    return await work();
  } catch (error) {
    if (isRefusal(error)) return undefined;
    throw error;
  }
}
