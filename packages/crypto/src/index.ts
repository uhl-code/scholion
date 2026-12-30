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
export { type KeyFile, type KeyFileError, readKeyFile, writeKeyFile } from './key-file.ts';
export { attachmentName, hasKeyIdentifier, keyFileName, keyIdentifier } from './names.ts';
export type {
  KeyFileNotice,
  KnownKey,
  KnownProject,
  LockedProject,
  Secret,
  UnlockError,
} from './opening.ts';
export { checkNewPassphrase, type NewPassphraseError, normalizePassphrase } from './passphrase.ts';
export type { DerivationError, DerivationWorker, StartWorker } from './passphrase-key.ts';
export type { ProjectKey } from './project-key.ts';
export { type Bytes, failure, type Result, success } from './result.ts';
export { sha256 } from './sha256.ts';
export {
  type Changed,
  changePassphrase,
  createProjectKey,
  type NewProjectKey,
  replaceRecoveryKey,
  type RewriteError,
  unlock,
  type Unlocked,
} from './unlock.ts';
