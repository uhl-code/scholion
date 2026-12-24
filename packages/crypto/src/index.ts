// Encryption envelope, key hierarchy and Argon2id worker — Web Crypto and one Argon2id build only
// (docs/tech/encryption.md, ADR-0012).
export type { Argon2idParameters } from './argon2id-parameters.ts';
export { type FileKind, type FilePlace, open, type OpenError, seal } from './envelope.ts';
export {
  type EncryptedHeader,
  type FileHeader,
  type HeaderError,
  plainHeader,
  type PlainHeader,
  readHeader,
} from './header.ts';
export { checkNewPassphrase, type NewPassphraseError, normalizePassphrase } from './passphrase.ts';
export type { DerivationError, DerivationWorker, StartWorker } from './passphrase-key.ts';
export { importProjectKey, type ProjectKey } from './project-key.ts';
export type { Bytes, Result } from './result.ts';
