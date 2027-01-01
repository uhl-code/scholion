import { describe, expect, it, vi } from 'vitest';
import { open, seal } from './envelope.ts';
import { type KeyFile, readKeyFile, writeKeyFile } from './key-file.ts';
import { keyFileName, keyIdentifier } from './names.ts';
import type { KnownProject, Secret } from './opening.ts';
import type { StartWorker } from './passphrase-key.ts';
import type { Result } from './result.ts';
import { argon2idHere, parametersIgnored } from './testing/derivation-workers.ts';
import { contentOfLength, PLACE } from './testing/files.ts';
import { KEY_FILES } from './testing/vectors.ts';
import {
  changePassphrase,
  createProjectKey,
  type NewProjectKey,
  replaceRecoveryKey,
  unlock,
  type Unlocked,
} from './unlock.ts';

const { projectId } = PLACE;
const PASSPHRASE = 'correct horse battery staple';
const NEW = 'six random words are much better';
const NOT_OPENED = { ok: false, error: { code: 'not-opened' } };

function valueOf<Value>(result: Result<Value, { readonly code: string }>): Value {
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

const create = async (startWorker = parametersIgnored): Promise<NewProjectKey> =>
  valueOf(await createProjectKey(startWorker, projectId, PASSPHRASE));

const { key, keyFile, recoveryKey } = await create();
const elsewhere = await create();
const identifier = await keyIdentifier(key, projectId);
/** The project on a device that keeps `copy`. */
const knownWith = (copy: KeyFile | undefined): KnownProject => ({
  projectId,
  known: { identifier, copy },
});
const PROJECT = knownWith(keyFile);
/** The same on a device that has never opened it. */
const UNKNOWN = { projectId, known: undefined };
const SECRETS: readonly [string, Secret][] = [
  ['the passphrase', { passphrase: PASSPHRASE }],
  ['the recovery key', { recoveryKey }],
];

const never: StartWorker = () => {
  throw new Error('No worker is needed here.');
};

const openWith = async (file: KeyFile, secret: Secret, project = PROJECT): Promise<Unlocked> =>
  valueOf(await unlock(parametersIgnored, project, file, secret));

/** The file with the entry of one method damaged. */
const damaged = (method: 'passphrase' | 'recoveryKey', file = keyFile): KeyFile => ({
  ...file,
  [method]: { ...file[method], wrappedKey: '00'.repeat(48) },
});

describe('a new project key', () => {
  it.each(SECRETS)('ENC-02: opens with %s, after its file was stored', async (_, secret) => {
    const stored = valueOf(readKeyFile(valueOf(writeKeyFile(keyFile))));
    const opened = await openWith(stored, secret);
    expect(opened.notices).toEqual([]);
    expect(opened.key.epoch).toBe(0);
    expect(await keyFileName(opened.key, projectId)).toBe(await keyFileName(key, projectId));
    const file = await seal(key, PLACE, contentOfLength(100));
    expect(valueOf(await open(opened.key, PLACE, file))).toEqual(contentOfLength(100));
  });

  it('ENC-02: opens with the passphrase and the recovery key as someone else types them', async () => {
    const typed: Secret[] = [
      { passphrase: ' correct  horse\u00A0battery staple ' },
      { recoveryKey: recoveryKey.toLowerCase().replaceAll('-', ' ') },
    ];
    for (const secret of typed) expect((await openWith(keyFile, secret)).key.epoch).toBe(0);
  });

  it('ENC-01: is another one each time, and so is everything around it', async () => {
    const other = await create();
    expect(await keyIdentifier(other.key, projectId)).not.toBe(identifier);
    expect(other.recoveryKey).not.toBe(recoveryKey);
    const random = [keyFile, other.keyFile].flatMap(({ passphrase, recoveryKey: entry, mac }) => [
      passphrase.salt,
      passphrase.nonce,
      passphrase.wrappedKey,
      entry.nonce,
      entry.wrappedKey,
      mac,
    ]);
    expect(new Set(random).size).toBe(12);
  });

  it('ENC-01: leaves neither its random bytes nor those of the recovery key behind', async () => {
    const random = vi.spyOn(crypto, 'getRandomValues');
    await create();
    const secrets = random.mock.results
      .map(({ value }) => value as Uint8Array)
      .filter(({ length }) => length === 32);
    random.mockRestore();
    expect(secrets).toEqual([new Uint8Array(32), new Uint8Array(32)]);
  });

  it('ENC-01: cannot be read out after unlocking', async () => {
    const { hkdf } = (await openWith(keyFile, { recoveryKey })).key;
    expect(hkdf.extractable).toBe(false);
    expect(hkdf.usages).toEqual(['deriveKey']);
    await expect(crypto.subtle.exportKey('raw', hkdf)).rejects.toThrow();
  });

  it.each([
    ['', { code: 'empty' }],
    ['two\nlines', { code: 'unsupported-character' }],
  ])('ENC-02: is not made for the passphrase %j', async (passphrase, error) => {
    expect(await createProjectKey(never, projectId, passphrase)).toEqual({ ok: false, error });
  });

  it('ENC-01: is not made where Argon2id cannot run', async () => {
    expect(await createProjectKey(never, projectId, PASSPHRASE)).toMatchObject({
      ok: false,
      error: { code: 'derivation-failed' },
    });
  });

  it('ENC-01: is not made for a project ID that no file can belong to', async () => {
    await expect(createProjectKey(parametersIgnored, 'prj ü', PASSPHRASE)).rejects.toThrow(
      TypeError,
    );
  });
});

describe('unlocking', () => {
  it.each<[string, Secret, string]>([
    ['another passphrase', { passphrase: 'Correct horse battery staple' }, 'not-opened'],
    ['no passphrase', { passphrase: ' ' }, 'empty-passphrase'],
    ['a mistyped recovery key', { recoveryKey: recoveryKey.slice(1) }, 'mistyped-recovery-key'],
    ['the recovery key of another project', { recoveryKey: elsewhere.recoveryKey }, 'not-opened'],
  ])('ENC-02: fails with %s', async (_, secret, code) => {
    expect(await unlock(parametersIgnored, PROJECT, keyFile, secret)).toEqual({
      ok: false,
      error: { code },
    });
  });

  it.each([2, 17, 3.5, 2 ** 32 + 3])(
    'ENC-01: refuses %d passes before any work, and not as a wrong passphrase',
    async (passes) => {
      const changed = { ...keyFile, passphrase: { ...keyFile.passphrase, passes } };
      expect(await unlock(never, UNKNOWN, changed, { passphrase: PASSPHRASE })).toEqual({
        ok: false,
        error: { code: 'unsupported-parameters' },
      });
    },
  );

  it('ENC-02: opens with the recovery key whatever Argon2id parameters the file has', async () => {
    for (const passes of [0, 2, 17, 2 ** 32 - 1]) {
      const changed = { ...keyFile, passphrase: { ...keyFile.passphrase, passes } };
      const file = valueOf(readKeyFile(valueOf(writeKeyFile(changed))));
      const opened = valueOf(await unlock(never, UNKNOWN, file, { recoveryKey }));
      expect(opened.notices).toEqual(['damaged']);
    }
  });

  // The stand-in derives the same key whatever the parameters are, so with other passes or another
  // salt it is their binding that refuses, not another derivation.
  it.each<[string, (file: KeyFile) => KeyFile]>([
    ['more passes', (file) => ({ ...file, passphrase: { ...file.passphrase, passes: 6 } })],
    ['fewer passes', (file) => ({ ...file, passphrase: { ...file.passphrase, passes: 4 } })],
    [
      'another salt',
      (file) => ({ ...file, passphrase: { ...file.passphrase, salt: '00'.repeat(16) } }),
    ],
    [
      'other nonces',
      (file) => ({
        ...file,
        passphrase: { ...file.passphrase, nonce: '00'.repeat(12) },
        recoveryKey: { ...file.recoveryKey, nonce: '00'.repeat(12) },
      }),
    ],
    ['another epoch', (file) => ({ ...file, epoch: 1 })],
    [
      'other revisions',
      (file) => ({
        ...file,
        passphrase: { ...file.passphrase, revision: 2 },
        recoveryKey: { ...file.recoveryKey, revision: 2 },
      }),
    ],
    [
      'the entries of the two methods swapped',
      (file) => ({
        ...file,
        passphrase: { ...file.passphrase, ...file.recoveryKey },
        recoveryKey: file.passphrase,
      }),
    ],
  ])('ENC-01: a key file with %s opens nothing', async (what, change) => {
    const changed = change(keyFile);
    const passphrase = { passphrase: PASSPHRASE };
    expect(await unlock(parametersIgnored, UNKNOWN, changed, passphrase)).toEqual(NOT_OPENED);
    // The entry of the recovery key is as it was, which opens and tells of the other one.
    const withRecoveryKey = await unlock(never, UNKNOWN, changed, { recoveryKey });
    if (what.endsWith('passes') || what === 'another salt') {
      expect(valueOf(withRecoveryKey).notices).toEqual(['damaged']);
    } else expect(withRecoveryKey).toEqual(NOT_OPENED);
  });

  it.each(SECRETS)(
    'ENC-01: a key file in another project opens nothing with %s',
    async (_, secret) => {
      for (const other of ['prj-0001test', '', 'prj ü', 'x'.repeat(70_000)]) {
        const project = { ...PROJECT, projectId: other };
        expect(await unlock(parametersIgnored, project, keyFile, secret)).toEqual(NOT_OPENED);
      }
    },
  );

  it('ENC-08: refuses another key than the one this device knows, even with its passphrase', async () => {
    const swapped = elsewhere.keyFile;
    const secret = { passphrase: PASSPHRASE };
    const project = knownWith(undefined);
    for (const refused of [
      await unlock(parametersIgnored, project, swapped, secret),
      await changePassphrase(parametersIgnored, project, swapped, secret, NEW),
      await replaceRecoveryKey(parametersIgnored, project, swapped, secret),
    ]) {
      expect(refused).toEqual({ ok: false, error: { code: 'another-key' } });
    }
    expect(valueOf(await unlock(parametersIgnored, UNKNOWN, swapped, secret))).toMatchObject({
      notices: [],
      keyFile: swapped,
    });
  });

  it('ENC-08: opens with the key this device knows if the file has another one', async () => {
    // Whichever of the two entries is tried first.
    for (const swapped of [elsewhere.keyFile, (await create()).keyFile, (await create()).keyFile]) {
      for (const [, secret] of SECRETS) {
        const opened = await openWith(swapped, secret);
        expect(opened).toMatchObject({ notices: ['damaged'], keyFile });
        expect(await keyIdentifier(opened.key, projectId)).toBe(identifier);
      }
    }
  });

  it.each<[string, KeyFile, Secret]>([
    ['the entry of the recovery key', damaged('recoveryKey'), { passphrase: PASSPHRASE }],
    ['the entry of the passphrase', damaged('passphrase'), { recoveryKey }],
    ['the mac', { ...keyFile, mac: '00'.repeat(32) }, { recoveryKey }],
  ])('ENC-02: tells at once that %s was changed or damaged', async (_, file, secret) => {
    const first = valueOf(await unlock(parametersIgnored, UNKNOWN, file, secret));
    expect(first).toMatchObject({ notices: ['damaged'], keyFile: undefined });
    // A device with a copy can put it right.
    expect(await openWith(file, secret)).toMatchObject({ notices: ['damaged'], keyFile });
  });

  // What Argon2id gives is overwritten in the worker (argon2id-worker.test.ts).
  it('ENC-01: leaves no bytes of the recovery key behind', async () => {
    const imported = vi.spyOn(crypto.subtle, 'importKey');
    await openWith(keyFile, { recoveryKey });
    const raw = imported.mock.calls.map(([, data]) => data as unknown as Uint8Array);
    imported.mockRestore();
    expect(raw).toEqual([new Uint8Array(32)]);
  });

  it.each(KEY_FILES)(
    'ENC-01: opens the key file of the fixed vector with its passphrase: $comment',
    async (vector) => {
      const { passphrase } = vector;
      const project = { projectId: vector.projectId, known: undefined };
      const opened = await unlock(argon2idHere, project, vector.keyFile.content, { passphrase });
      expect(valueOf(opened)).toMatchObject({ notices: [], keyFile: vector.keyFile.content });
      expect(await keyIdentifier(valueOf(opened).key, vector.projectId)).toBe(vector.keyIdentifier);
    },
    30_000,
  );
});

describe('a changed passphrase', () => {
  const change = async (current: Secret, file = keyFile, project = PROJECT): Promise<KeyFile> =>
    valueOf(await changePassphrase(parametersIgnored, project, file, current, NEW)).keyFile;

  it.each(SECRETS)('ENC-02: given %s, opens every file as it was', async (_, current) => {
    const file = await seal(key, PLACE, contentOfLength(70_000));
    const changed = await change(current);
    const project = knownWith(changed);
    const opened = await openWith(changed, { passphrase: NEW }, project);
    expect(opened.notices).toEqual([]);
    expect(valueOf(await open(opened.key, PLACE, file))).toEqual(contentOfLength(70_000));
    const old = { passphrase: PASSPHRASE };
    expect(await unlock(parametersIgnored, project, changed, old)).toEqual(NOT_OPENED);
    expect((await openWith(changed, { recoveryKey }, project)).notices).toEqual([]);
  });

  it('ENC-02: changes its own entry in the key file and nothing else', async () => {
    const before = {
      ...keyFile,
      passkeys: ['from a newer version'],
      passphrase: { ...keyFile.passphrase, note: 'about the old one' },
      recoveryKey: { ...keyFile.recoveryKey, note: 'kept' },
    };
    const { passphrase, mac, ...rest } = await change({ recoveryKey }, before, knownWith(before));
    const { passphrase: old, mac: oldMac, ...same } = before;
    expect(rest).toEqual(same);
    expect([old.revision, passphrase.revision]).toEqual([1, 2]);
    expect(mac).not.toBe(oldMac);
    expect(passphrase.salt).not.toBe(old.salt);
    expect(passphrase.nonce).not.toBe(old.nonce);
    expect(Object.keys(passphrase).toSorted()).toEqual(Object.keys(keyFile.passphrase).toSorted());
  });

  it('ENC-02: repairs a damaged entry, given the recovery key', async () => {
    for (const copy of [keyFile, undefined]) {
      const repaired = await change({ recoveryKey }, damaged('passphrase'), knownWith(copy));
      expect(repaired.passphrase.revision).toBe(2);
      const opened = await openWith(repaired, { passphrase: NEW }, knownWith(repaired));
      expect(opened.notices).toEqual([]);
    }
  });

  it('ENC-02: stays possible whatever revision a damaged file claims', async () => {
    const passphrase = { ...keyFile.passphrase, revision: 0xffff_ffff };
    const repaired = await change({ recoveryKey }, { ...keyFile, passphrase });
    expect(repaired.passphrase.revision).toBe(2 ** 31 + 1);
    const again = await change({ passphrase: NEW }, repaired, knownWith(repaired));
    expect(again.passphrase.revision).toBe(2 ** 31 + 2);
  });

  it('ENC-02: ends with a message at the highest revision', async () => {
    const vector = KEY_FILES.find(
      ({ keyFile: { content } }) => content.passphrase.revision === 0xffff_ffff,
    );
    if (vector === undefined) throw new Error('No such vector.');
    const known = { identifier: vector.keyIdentifier, copy: undefined };
    const project = { projectId: vector.projectId, known };
    const secret = { recoveryKey: vector.recoveryKeyText };
    expect(await changePassphrase(never, project, vector.keyFile.content, secret, NEW)).toEqual({
      ok: false,
      error: { code: 'too-many-changes' },
    });
  });

  it('ENC-02: is not written next to a damaged entry of the recovery key', async () => {
    const secret = { passphrase: PASSPHRASE };
    for (const copy of [keyFile, undefined]) {
      const project = knownWith(copy);
      expect(
        await changePassphrase(parametersIgnored, project, damaged('recoveryKey'), secret, NEW),
      ).toEqual({ ok: false, error: { code: 'damaged-key-file' } });
    }
  });

  it('ENC-02: needs the current one, before anything slow is done for the new one', async () => {
    const startWorker = vi.fn(parametersIgnored);
    const wrong = { passphrase: 'a guess' };
    expect(await changePassphrase(startWorker, PROJECT, keyFile, wrong, NEW)).toEqual(NOT_OPENED);
    expect(startWorker).toHaveBeenCalledTimes(1);
  });

  it('ENC-02: has to be one that every device reads alike', async () => {
    expect(await changePassphrase(never, PROJECT, keyFile, { recoveryKey }, ' ')).toEqual({
      ok: false,
      error: { code: 'empty' },
    });
  });

  it('ENC-01: shows the project key only after the last worker, and to nobody afterwards', async () => {
    const decrypt = vi.spyOn(crypto.subtle, 'decrypt');
    const shownBefore: number[] = [];
    const startWorker: StartWorker = () => ({
      ...parametersIgnored(),
      terminate: () => {
        shownBefore.push(decrypt.mock.calls.length);
      },
    });
    valueOf(await changePassphrase(startWorker, PROJECT, keyFile, { passphrase: PASSPHRASE }, NEW));
    const shown = await Promise.all(
      decrypt.mock.results.map(({ value }) => value as Promise<ArrayBuffer>),
    );
    decrypt.mockRestore();
    expect(shownBefore.length).toBeGreaterThan(1);
    expect(new Set(shownBefore)).toEqual(new Set([0]));
    expect(shown.map((raw) => new Uint8Array(raw))).toEqual([new Uint8Array(32)]);
  });
});

describe('a replaced recovery key', () => {
  const replace = async (current: Secret, file = keyFile): Promise<Omit<NewProjectKey, 'key'>> =>
    valueOf(await replaceRecoveryKey(parametersIgnored, PROJECT, file, current));

  it.each(SECRETS)(
    'ENC-02: given %s, opens the project instead of the old one',
    async (_, current) => {
      const replaced = await replace(current);
      expect(replaced.recoveryKey).not.toBe(recoveryKey);
      const project = knownWith(replaced.keyFile);
      const fresh = { recoveryKey: replaced.recoveryKey };
      expect((await openWith(replaced.keyFile, fresh, project)).notices).toEqual([]);
      expect(await unlock(never, project, replaced.keyFile, { recoveryKey })).toEqual(NOT_OPENED);
      expect(replaced.keyFile.passphrase).toEqual(keyFile.passphrase);
      expect(replaced.keyFile.recoveryKey.revision).toBe(2);
    },
  );

  it('ENC-02: repairs a damaged entry, given the passphrase', async () => {
    const { keyFile: file, recoveryKey: fresh } = await replace(
      { passphrase: PASSPHRASE },
      damaged('recoveryKey'),
    );
    for (const secret of [{ passphrase: PASSPHRASE }, { recoveryKey: fresh }]) {
      expect((await openWith(file, secret, knownWith(file))).notices).toEqual([]);
    }
  });

  it('ENC-02: is not written next to a damaged entry of the passphrase', async () => {
    const file = damaged('passphrase');
    expect(await replaceRecoveryKey(never, PROJECT, file, { recoveryKey })).toEqual({
      ok: false,
      error: { code: 'damaged-key-file' },
    });
  });

  it('ENC-02: needs a current secret', async () => {
    const wrong = { recoveryKey: elsewhere.recoveryKey };
    expect(await replaceRecoveryKey(never, PROJECT, keyFile, wrong)).toEqual(NOT_OPENED);
  });

  it('ENC-01: leaves no key bytes behind', async () => {
    const random = vi.spyOn(crypto, 'getRandomValues');
    const decrypt = vi.spyOn(crypto.subtle, 'decrypt');
    await replace({ recoveryKey });
    const recovery = random.mock.results
      .map(({ value }) => value as Uint8Array)
      .filter(({ length }) => length === 32);
    const shown = await Promise.all(
      decrypt.mock.results.map(({ value }) => value as Promise<ArrayBuffer>),
    );
    random.mockRestore();
    decrypt.mockRestore();
    expect(recovery).toEqual([new Uint8Array(32)]);
    expect(shown.map((raw) => new Uint8Array(raw))).toEqual([new Uint8Array(32)]);
  });
});
