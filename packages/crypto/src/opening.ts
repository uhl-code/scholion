// Opens the entries of a key file and finds out which of them count
// (docs/tech/encryption.md#key-files).
import type { WrappingUse } from './argon2id-protocol.ts';
import {
  argon2idOf,
  type Binding,
  type Entries,
  hasGenuineMac,
  type KeyFile,
  type Method,
  newer,
  unwrap,
  type WrappedKey,
} from './key-file.ts';
import { hasKeyIdentifier } from './names.ts';
import { type DerivationError, passphraseKey, type StartWorker } from './passphrase-key.ts';
import type { ProjectKey } from './project-key.ts';
import { type MistypedRecoveryKey, parseRecoveryKey, recoveryWrappingKey } from './recovery-key.ts';
import { failure, type Result, success } from './result.ts';

/** What the user enters to open a project. */
export type Secret = { readonly passphrase: string } | { readonly recoveryKey: string };

/** What this device remembers, outside the project, of the key it has opened. */
export interface KnownKey {
  /** Its `keyIdentifier`. */
  readonly identifier: string;
  /** The last key file that `unlock` or a change returned; undefined if there was none. */
  readonly copy: KeyFile | undefined;
}

export interface LockedProject {
  readonly projectId: string;
  /** That a device knows nothing of the key yet has to be said with `undefined`. */
  readonly known: KnownKey | undefined;
}

export interface KnownProject extends LockedProject {
  readonly known: KnownKey;
}

export type UnlockError =
  | DerivationError
  | MistypedRecoveryKey
  /**
   * Another passphrase or recovery key than the project's, or the key file was changed or belongs
   * to another project: nothing can tell which, and the message must not rule any of it out.
   */
  | { readonly code: 'not-opened' }
  /** It opens, but to another project key than the one this device knows (ENC-08). */
  | { readonly code: 'another-key' };

export interface Opener {
  readonly wrappingKey: CryptoKey;
  readonly binding: Binding;
  readonly wrapped: WrappedKey;
}

export interface Opened extends Opener {
  readonly key: ProjectKey;
  readonly method: Method;
  /** The file whose entry has opened: the project's or the copy. */
  readonly source: KeyFile;
}

/** What the user has to be told after a project was opened. */
export type KeyFileNotice =
  /**
   * The secret they entered opens, but does not count any more: it was replaced on another device,
   * or an older file came back. They enter the newer one or set it anew; until then nothing is
   * stored. Refusing it would lock out an owner whose secrets someone else has replaced.
   */
  | 'secret-outdated'
  /**
   * The entry of the other method was changed or damaged and will probably not open. They set it
   * anew or, if there is a `keyFile`, have the state put back that this device kept.
   */
  | 'damaged'
  /** The other method has another secret than this device knew, set on another device. */
  | 'other-replaced';

/** Opens the project with `secret` and merges its key file with the copy of this device. */
export async function openAndMerge(
  startWorker: StartWorker,
  project: LockedProject,
  keyFile: KeyFile,
  secret: Secret,
  uses: readonly WrappingUse[],
): Promise<Result<Opened & Merged & { readonly notices: readonly KeyFileNotice[] }, UnlockError>> {
  const opened = await openWith(startWorker, project, keyFile, secret, uses);
  if (!opened.ok) return opened;
  const merged = await merge(project, keyFile, opened.value);
  return success({ ...opened.value, ...merged, notices: noticesOf(opened.value, merged) });
}

function noticesOf({ method, wrapped }: Opened, merged: Merged): KeyFileNotice[] {
  const other = otherThan(method);
  const known = merged.copy?.[other].wrappedKey;
  const notices: KeyFileNotice[] = [];
  if (merged[method]?.wrappedKey !== wrapped.wrappedKey) notices.push('secret-outdated');
  if (!merged.intact) notices.push('damaged');
  if (known !== undefined && merged[other]?.wrappedKey !== known) notices.push('other-replaced');
  return notices;
}

/**
 * Tries the project's file and the copy of this device, the newer entry first. If the
 * same passphrase was set twice, both open, and the older entry would look outdated.
 */
async function openWith(
  startWorker: StartWorker,
  { projectId, known }: LockedProject,
  keyFile: KeyFile,
  secret: Secret,
  uses: readonly WrappingUse[],
): Promise<Result<Opened, UnlockError>> {
  const method: Method = 'recoveryKey' in secret ? 'recoveryKey' : 'passphrase';
  let error: UnlockError | undefined;
  for (const source of sources(method, keyFile, known?.copy)) {
    const opener = await openerFor(startWorker, projectId, source, secret, uses);
    if (!opener.ok) {
      // Only the parameters can be right in the other file; what else fails, fails there too.
      if (opener.error.code !== 'unsupported-parameters') return opener;
      error ??= opener.error;
      continue;
    }
    const { wrappingKey, binding, wrapped } = opener.value;
    const key = await unwrap(wrappingKey, binding, wrapped);
    if (key === undefined) {
      if (error?.code !== 'another-key') error = { code: 'not-opened' };
    } else if (known === undefined || (await hasKeyIdentifier(key, projectId, known.identifier))) {
      return success({ ...opener.value, key, method, source });
    } else error = { code: 'another-key' };
  }
  return failure(error ?? { code: 'not-opened' });
}

/** The revisions are only claims here. They decide what is tried first, and that saves a second. */
function sources(method: Method, keyFile: KeyFile, copy: KeyFile | undefined): KeyFile[] {
  if (copy === undefined || opensAlike(method, keyFile, copy)) return [keyFile];
  const first = newer<WrappedKey>(keyFile[method], copy[method]);
  return first === keyFile[method] ? [keyFile, copy] : [copy, keyFile];
}

function opensAlike(method: Method, one: KeyFile, other: KeyFile): boolean {
  const [first = '', second = ''] = [one, other].map((file) => {
    const { revision, nonce, wrappedKey } = file[method];
    const { memoryKiB, passes, lanes, salt } = file.passphrase;
    const work = method === 'passphrase' ? [memoryKiB, passes, lanes, salt] : [];
    return JSON.stringify([file.epoch, revision, nonce, wrappedKey, ...work]);
  });
  return first === second;
}

export interface Merged {
  /** Whether the project's file is genuine. */
  readonly intact: boolean;
  /** The copy of this device, if it is genuine. */
  readonly copy: KeyFile | undefined;
  /** Both files, for the members that this version does not know. */
  readonly base: KeyFile;
  /** The newest entry that is known to open; undefined if none is. */
  readonly passphrase: Entries['passphrase'] | undefined;
  readonly recoveryKey: Entries['recoveryKey'] | undefined;
}

async function merge(
  { projectId, known }: LockedProject,
  keyFile: KeyFile,
  { key, method, source }: Opened,
): Promise<Merged> {
  const intact = await hasGenuineMac(key, projectId, keyFile);
  const kept = known?.copy;
  const copy = kept !== undefined && (await hasGenuineMac(key, projectId, kept)) ? kept : undefined;
  const genuine = [intact ? keyFile : undefined, copy].filter((file) => file !== undefined);
  // The entry that has just opened is genuine, whatever the rest of its file is.
  const filesFor = (each: Method): KeyFile[] => (each === method ? [...genuine, source] : genuine);
  return {
    intact,
    copy,
    base: { ...copy, ...keyFile },
    passphrase: newest(filesFor('passphrase').map(({ passphrase }) => passphrase)),
    recoveryKey: newest(filesFor('recoveryKey').map(({ recoveryKey }) => recoveryKey)),
  };
}

function newest<Entry extends WrappedKey>(entries: readonly Entry[]): Entry | undefined {
  const [first, ...others] = entries;
  return first === undefined ? undefined : others.reduce(newer<Entry>, first);
}

export function otherThan(method: Method): Method {
  return method === 'passphrase' ? 'recoveryKey' : 'passphrase';
}

/** The key that `secret` gives and the entry it belongs to. Whether it fits, only its use shows. */
async function openerFor(
  startWorker: StartWorker,
  projectId: string,
  { epoch, passphrase, recoveryKey }: KeyFile,
  secret: Secret,
  uses: readonly WrappingUse[],
): Promise<Result<Opener, UnlockError>> {
  if ('recoveryKey' in secret) {
    const raw = await parseRecoveryKey(secret.recoveryKey);
    if (!raw.ok) return raw;
    try {
      const wrappingKey = await recoveryWrappingKey(raw.value, uses);
      const binding = { projectId, epoch, revision: recoveryKey.revision, argon2id: undefined };
      return success({ wrappingKey, binding, wrapped: recoveryKey });
    } finally {
      raw.value.fill(0);
    }
  }
  const argon2id = argon2idOf(passphrase);
  const wrappingKey = await passphraseKey(startWorker, secret.passphrase, argon2id, uses);
  if (!wrappingKey.ok) return wrappingKey;
  const binding = { projectId, epoch, revision: passphrase.revision, argon2id };
  return success({ wrappingKey: wrappingKey.value, binding, wrapped: passphrase });
}
