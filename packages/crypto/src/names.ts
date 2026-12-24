// What follows from a project key and may be seen without giving it away
// (docs/tech/encryption.md#key-identifier-and-attachment-names).
import { fromHex, join, toHex, uint32, utf8 } from './bytes.ts';
import { macKey, type ProjectKey } from './project-key.ts';
import type { Bytes } from './result.ts';

const SHA_256_BYTES = 32;
const IDENTIFIER_CHARS_IN_NAME = 16;

/**
 * What a device remembers next to a project, outside it, to notice another key later (ENC-08).
 * Compare it through {@link hasKeyIdentifier}.
 */
export async function keyIdentifier(key: ProjectKey, projectId: string): Promise<string> {
  const mac = await macKey(key.hkdf, 'SCHL/1/key-identifier', ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', mac, identified(key, projectId)));
}

/** Whether `remembered` is the identifier of this key for this project. */
export async function hasKeyIdentifier(
  key: ProjectKey,
  projectId: string,
  remembered: string,
): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/u.test(remembered)) return false;
  const mac = await macKey(key.hkdf, 'SCHL/1/key-identifier', ['verify']);
  return crypto.subtle.verify('HMAC', mac, fromHex(remembered), identified(key, projectId));
}

/**
 * Where the key file of this key belongs, inside `.scholion/`. Each key has a name of its own, so
 * that no device ever overwrites the only way to another key.
 */
export async function keyFileName(key: ProjectKey, projectId: string): Promise<string> {
  const identifier = await keyIdentifier(key, projectId);
  return `keys/${String(key.epoch)}-${identifier.slice(0, IDENTIFIER_CHARS_IN_NAME)}.json`;
}

/**
 * The name of an attachment in `blobs/`, from the SHA-256 of its content: a plain hash would let
 * anyone confirm that the project has a file they know.
 */
export async function attachmentName(key: ProjectKey, sha256: Bytes): Promise<string> {
  if (sha256.length !== SHA_256_BYTES) throw new RangeError('Not a SHA-256.');
  const mac = await macKey(key.hkdf, 'SCHL/1/attachment-name', ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', mac, sha256));
}

/** The epoch has a fixed length and stands first, so the two need no separator. */
function identified({ epoch }: ProjectKey, projectId: string): Bytes {
  return join(uint32(epoch), utf8(projectId));
}
