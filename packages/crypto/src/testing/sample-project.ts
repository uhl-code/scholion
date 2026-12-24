// A small encrypted project as this package writes it, with fresh keys and salts every time. The
// reference decryptor in ../../reference has to open it (docs/tech/encryption.md#tests).
import { utf8 } from '../bytes.ts';
import { type FileKind, seal } from '../envelope.ts';
import { writeKeyFile } from '../key-file.ts';
import { attachmentName, keyFileName, keyIdentifier } from '../names.ts';
import type { Bytes, Result } from '../result.ts';
import { changePassphrase, createProjectKey } from '../unlock.ts';
import { argon2idHere } from './derivation-workers.ts';
import { contentOfLength } from './files.ts';

const PROJECT_ID = 'prj-0sample0';
/** The device's part of a name. */
const DEVICE = 'dev-0sample0';

export interface SampleProject {
  /** As someone types it: with a decomposed ü, a no-break space and one space too many. */
  readonly typedPassphrase: string;
  readonly recoveryKey: string;
  /** Every file of the project folder by its path. */
  readonly files: ReadonlyMap<string, Bytes>;
  /** What the encrypted ones hold, by their logical names. */
  readonly contents: ReadonlyMap<string, Bytes>;
}

export async function sampleProject(): Promise<SampleProject> {
  // Both entries of the key file have a history of their own: the passphrase was changed once.
  const created = valueOf(await createProjectKey(argon2idHere, PROJECT_ID, 'the first one'));
  const { key, recoveryKey } = created;
  const identifier = await keyIdentifier(key, PROJECT_ID);
  const project = { projectId: PROJECT_ID, known: { identifier, copy: created.keyFile } };
  const { keyFile } = valueOf(
    await changePassphrase(argon2idHere, project, created.keyFile, { recoveryKey }, 'grün und Tee'),
  );

  const attachment = contentOfLength(300);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', attachment));
  const plain: readonly (readonly [FileKind, string, Bytes])[] = [
    ['update', `sync/${DEVICE}/1-1.loro`, contentOfLength(0)],
    ['update', `sync/${DEVICE}/1-2.loro`, contentOfLength(1)],
    // With the length in front, exactly one full segment, and one byte more.
    ['update', `sync/${DEVICE}/1-3.loro`, contentOfLength(65_528)],
    ['update', `sync/${DEVICE}/1-4.loro`, contentOfLength(65_529)],
    ['snapshot', `snapshots/${DEVICE}-20261224T120000.000Z.loro`, contentOfLength(1_500_000)],
    ['attachment', `blobs/${await attachmentName(key, hash)}`, attachment],
    ['change-set', 'changes/chg-0sample0.json', utf8('{"title":"Prüfung des Vorsatzes"}')],
    ['mirror-map', `mirror/${DEVICE}.json`, utf8('{}')],
    ['search-index', 'cache/search-index', contentOfLength(5_000)],
  ];
  const files = new Map([
    ['scholion.json', utf8(JSON.stringify(manifest))],
    [`.scholion/${await keyFileName(key, PROJECT_ID)}`, valueOf(writeKeyFile(keyFile))],
  ]);
  for (const [kind, name, content] of plain) {
    files.set(`.scholion/${name}`, await seal(key, { projectId: PROJECT_ID, kind, name }, content));
  }
  return {
    typedPassphrase: ' gru\u0308n und\u00a0 Tee',
    recoveryKey,
    files,
    contents: new Map(plain.map(([, name, content]) => [name, content])),
  };
}

const manifest = {
  format: 'scholion-vault',
  formatVersion: 1,
  projectId: PROJECT_ID,
  encryption: { suite: 1 },
};

function valueOf<Value>(result: Result<Value, { readonly code: string }>): Value {
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}
