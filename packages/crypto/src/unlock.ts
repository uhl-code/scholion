// Creates and opens the key file of a project key (docs/tech/encryption.md#key-files). Belongs,
// like the project key itself, in the storage worker.
import { toHex } from './bytes.ts';
import {
  type Binding,
  type Entries,
  type KeyFile,
  type Method,
  reveal,
  signKeyFile,
  wrap,
} from './key-file.ts';
import {
  type KnownProject,
  type KeyFileNotice,
  type LockedProject,
  openAndMerge,
  type Opener,
  otherThan,
  type Secret,
  type UnlockError,
} from './opening.ts';
import { checkNewPassphrase, type NewPassphraseError } from './passphrase.ts';
import {
  type DerivationError,
  newParameters,
  passphraseKey,
  type StartWorker,
} from './passphrase-key.ts';
import { importProjectKey, PROJECT_KEY_BYTES, type ProjectKey } from './project-key.ts';
import { RECOVERY_KEY_BYTES, recoveryKeyText, recoveryWrappingKey } from './recovery-key.ts';
import { type Bytes, failure, type Result, success } from './result.ts';

const HIGHEST_REVISION = 0xffff_ffff;
/** What an unauthenticated file can claim at most, which leaves room for changes afterwards. */
const HIGHEST_CLAIM = 0x8000_0000;

export type RewriteError =
  /** The entry that would stay may be dead. It has to be set anew, or the copy put back, first. */
  | { readonly code: 'damaged-key-file' }
  /** Nobody gets here by changing a passphrase; only a new project key helps. */
  | { readonly code: 'too-many-changes' };

export interface NewProjectKey {
  readonly key: ProjectKey;
  /** Has to be stored, under the name `keyFileName` gives, before the first file is encrypted. */
  readonly keyFile: KeyFile;
  /** Shown once. Nothing can compute it again. */
  readonly recoveryKey: string;
}

/** Makes the first key of a project, open to this passphrase and to a fresh recovery key. */
export async function createProjectKey(
  startWorker: StartWorker,
  projectId: string,
  passphrase: string,
): Promise<Result<NewProjectKey, NewPassphraseError | DerivationError>> {
  const wrapNew = await passphraseWrapper(startWorker, passphrase);
  if (!wrapNew.ok) return wrapNew;
  const place = { projectId, epoch: 0, revision: 1 };
  const raw = crypto.getRandomValues(new Uint8Array(PROJECT_KEY_BYTES));
  try {
    const forPassphrase = await wrapNew.value(place, raw);
    const { entry, recoveryKey } = await wrapForNewRecoveryKey(place, raw);
    const key = await importProjectKey(raw, place.epoch);
    const entries = { passphrase: forPassphrase, recoveryKey: entry };
    return success({ key, keyFile: await signKeyFile(key, projectId, entries), recoveryKey });
  } finally {
    raw.fill(0);
  }
}

export interface Unlocked {
  readonly key: ProjectKey;
  readonly notices: readonly KeyFileNotice[];
  /**
   * The newest entries of the project's file and this device's copy. It replaces both, unless a
   * notice asks for a decision first.
   */
  readonly keyFile: KeyFile | undefined;
}

export async function unlock(
  startWorker: StartWorker,
  project: LockedProject,
  keyFile: KeyFile,
  secret: Secret,
): Promise<Result<Unlocked, UnlockError>> {
  const opened = await openAndMerge(startWorker, project, keyFile, secret, ['unwrapKey']);
  if (!opened.ok) return opened;
  const { key, notices, base, passphrase, recoveryKey } = opened.value;
  const undecided =
    notices.includes('secret-outdated') || passphrase === undefined || recoveryKey === undefined;
  const newest = undecided
    ? undefined
    : await signKeyFile(key, project.projectId, { passphrase, recoveryKey }, base);
  return success({ key, notices, keyFile: newest });
}

export interface Changed {
  readonly keyFile: KeyFile;
  /** About the files as they were: one may have arrived since the project was opened. */
  readonly notices: readonly KeyFileNotice[];
}

/**
 * Wraps the same project key for a new passphrase. Only the key file changes: every file and the
 * recovery key stay as they are. `current` is the passphrase or the recovery key.
 */
export async function changePassphrase(
  startWorker: StartWorker,
  project: KnownProject,
  keyFile: KeyFile,
  current: Secret,
  newPassphrase: string,
): Promise<Result<Changed, UnlockError | RewriteError | NewPassphraseError>> {
  const rewrite = await prepareRewrite(startWorker, project, keyFile, current, 'passphrase');
  if (!rewrite.ok) return rewrite;
  const { key, notices, place, base, recoveryKey } = rewrite.value;
  // The slow work comes before the project key is in the clear.
  const wrapNew = await passphraseWrapper(startWorker, newPassphrase);
  if (!wrapNew.ok) return wrapNew;
  const entry = await withRevealed(rewrite.value, (raw) => wrapNew.value(place, raw));
  if (!entry.ok) return entry;
  const entries = { passphrase: entry.value, recoveryKey };
  return success({ keyFile: await signKeyFile(key, project.projectId, entries, base), notices });
}

/** Wraps the same project key for a fresh recovery key, after which the old one opens nothing. */
export async function replaceRecoveryKey(
  startWorker: StartWorker,
  project: KnownProject,
  keyFile: KeyFile,
  current: Secret,
): Promise<Result<Changed & { readonly recoveryKey: string }, UnlockError | RewriteError>> {
  const rewrite = await prepareRewrite(startWorker, project, keyFile, current, 'recoveryKey');
  if (!rewrite.ok) return rewrite;
  const { key, notices, place, base, passphrase } = rewrite.value;
  const made = await withRevealed(rewrite.value, (raw) => wrapForNewRecoveryKey(place, raw));
  if (!made.ok) return made;
  const { entry, recoveryKey } = made.value;
  const entries = { passphrase, recoveryKey: entry };
  return success({
    keyFile: await signKeyFile(key, project.projectId, entries, base),
    notices,
    recoveryKey,
  });
}

interface Rewrite extends Opener, Entries {
  readonly key: ProjectKey;
  /** Of the entry that is written. */
  readonly place: Place;
  readonly base: KeyFile;
  readonly notices: readonly KeyFileNotice[];
}

type Place = Omit<Binding, 'argon2id'>;

async function prepareRewrite(
  startWorker: StartWorker,
  project: KnownProject,
  keyFile: KeyFile,
  current: Secret,
  replaced: Method,
): Promise<Result<Rewrite, UnlockError | RewriteError>> {
  const uses = ['unwrapKey', 'decrypt'] as const;
  const opened = await openAndMerge(startWorker, project, keyFile, current, uses);
  if (!opened.ok) return opened;
  const found = opened.value;
  const { key, method } = found;
  const staying = found[otherThan(replaced)];
  if (staying === undefined || (!found.intact && method === replaced)) {
    return failure({ code: 'damaged-key-file' });
  }
  const claimed = found.intact ? 0 : Math.min(keyFile[replaced].revision, HIGHEST_CLAIM);
  const revision = Math.max(found[replaced]?.revision ?? 0, claimed) + 1;
  if (revision > HIGHEST_REVISION) return failure({ code: 'too-many-changes' });
  // The entry that is replaced may be missing. Nobody reads it.
  const { passphrase = keyFile.passphrase, recoveryKey = keyFile.recoveryKey } = found;
  const place = { projectId: project.projectId, epoch: key.epoch, revision };
  return success({ ...found, place, passphrase, recoveryKey });
}

/** Gives `work` the bytes of the project key and overwrites them afterwards. */
async function withRevealed<Value>(
  { wrappingKey, binding, wrapped }: Opener,
  work: (raw: Bytes) => Promise<Value>,
): Promise<Result<Value, UnlockError>> {
  const raw = await reveal(wrappingKey, binding, wrapped);
  if (raw === undefined) return failure({ code: 'not-opened' });
  try {
    return success(await work(raw));
  } finally {
    raw.fill(0);
  }
}

type PassphraseWrapper = (place: Place, raw: Bytes) => Promise<Entries['passphrase']>;

/** Checks a new passphrase and does everything slow about it. */
async function passphraseWrapper(
  startWorker: StartWorker,
  passphrase: string,
): Promise<Result<PassphraseWrapper, NewPassphraseError | DerivationError>> {
  const accepted = checkNewPassphrase(passphrase);
  if (!accepted.ok) return accepted;
  const parameters = await newParameters(startWorker);
  if (!parameters.ok) return parameters;
  const argon2id = parameters.value;
  const wrappingKey = await passphraseKey(startWorker, accepted.value, argon2id, ['encrypt']);
  if (!wrappingKey.ok) return wrappingKey;
  return success(async (place, raw) => ({
    ...argon2id,
    salt: toHex(argon2id.salt),
    ...(await wrap(wrappingKey.value, { ...place, argon2id }, raw)),
  }));
}

async function wrapForNewRecoveryKey(
  place: Place,
  raw: Bytes,
): Promise<{ readonly entry: Entries['recoveryKey']; readonly recoveryKey: string }> {
  const recovery = crypto.getRandomValues(new Uint8Array(RECOVERY_KEY_BYTES));
  try {
    const wrappingKey = await recoveryWrappingKey(recovery, ['encrypt']);
    const entry = await wrap(wrappingKey, { ...place, argon2id: undefined }, raw);
    return { entry, recoveryKey: await recoveryKeyText(recovery) };
  } finally {
    recovery.fill(0);
  }
}
