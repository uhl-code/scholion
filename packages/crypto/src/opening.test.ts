// What a device makes of a key file that is not the one it kept.
import { describe, expect, it, vi } from 'vitest';
import type { KeyFile } from './key-file.ts';
import { keyIdentifier } from './names.ts';
import type { KnownProject, Secret } from './opening.ts';
import type { Result } from './result.ts';
import { parametersIgnored as startWorker } from './testing/derivation-workers.ts';
import { PLACE } from './testing/files.ts';
import {
  changePassphrase,
  createProjectKey,
  replaceRecoveryKey,
  unlock,
  type Unlocked,
} from './unlock.ts';

const { projectId } = PLACE;

function valueOf<Value>(result: Result<Value, { readonly code: string }>): Value {
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

const first = valueOf(await createProjectKey(startWorker, projectId, 'passphrase 1'));
const identifier = await keyIdentifier(first.key, projectId);
const keeping = (copy: KeyFile): KnownProject => ({ projectId, known: { identifier, copy } });

const P1 = { passphrase: 'passphrase 1' };
const P2 = { passphrase: 'passphrase 2' };
const P3 = { passphrase: 'passphrase 3' };
const R1 = { recoveryKey: first.recoveryKey };

const changed = async (file: KeyFile, current: Secret, to: typeof P1): Promise<KeyFile> =>
  valueOf(await changePassphrase(startWorker, keeping(file), file, current, to.passphrase));
const replaced = async (
  file: KeyFile,
  current: Secret,
): Promise<{ readonly keyFile: KeyFile; readonly recoveryKey: string }> =>
  valueOf(await replaceRecoveryKey(startWorker, keeping(file), file, current));
const opened = async (copy: KeyFile, file: KeyFile, secret: Secret): Promise<Unlocked> =>
  valueOf(await unlock(startWorker, keeping(copy), file, secret));

const newPassphrase = await changed(first.keyFile, P1, P2);
const newRecoveryKey = await replaced(first.keyFile, P1);
const R2 = { recoveryKey: newRecoveryKey.recoveryKey };

describe('two devices that changed different entries of the same file', () => {
  it('ENC-02: lose neither change, whichever file arrived last', async () => {
    const files = [newPassphrase, newRecoveryKey.keyFile] as const;
    const merged = await Promise.all([
      opened(files[0], files[1], P2),
      opened(files[0], files[1], R2),
      opened(files[1], files[0], P2),
      opened(files[1], files[0], R2),
    ]);
    const { keyFile } = merged[0];
    if (keyFile === undefined) throw new Error('Nothing was merged.');
    expect(keyFile.passphrase).toEqual(newPassphrase.passphrase);
    expect(keyFile.recoveryKey).toEqual(newRecoveryKey.keyFile.recoveryKey);
    for (const each of merged) expect(each.keyFile).toEqual(keyFile);
    // Told is who did not make the change of the entry that they did not use.
    expect(merged.map(({ notice }) => notice)).toEqual([
      'other-replaced',
      undefined,
      undefined,
      'other-replaced',
    ]);
    for (const secret of [P2, R2]) {
      expect((await opened(keyFile, keyFile, secret)).notice).toBeUndefined();
    }
  });
});

describe('two devices that changed the same entry', () => {
  it('ENC-02: agree on one, and tell the user whose secret no longer counts', async () => {
    const [one, two] = [await replaced(first.keyFile, P1), await replaced(first.keyFile, P1)];
    const [a, b] = [
      await opened(one.keyFile, two.keyFile, P1),
      await opened(two.keyFile, one.keyFile, P1),
    ];
    expect(a.keyFile).toEqual(b.keyFile);
    expect([a.notice, b.notice].toSorted()).toEqual(['other-replaced', undefined]);
    const loser = a.notice === undefined ? two : one;
    const { recoveryKey } = loser;
    const late = await opened(loser.keyFile, loser === one ? two.keyFile : one.keyFile, {
      recoveryKey,
    });
    expect(late).toMatchObject({ notice: 'secret-replaced', keyFile: undefined });
  });
});

describe('an older key file that came back', () => {
  it('ENC-02: does not undo a replaced recovery key', async () => {
    const { keyFile } = newRecoveryKey;
    expect(await opened(keyFile, first.keyFile, P1)).toMatchObject({ notice: undefined, keyFile });
    expect(await opened(keyFile, first.keyFile, R2)).toMatchObject({ notice: undefined, keyFile });
  });

  it('ENC-02: opens with the replaced secret, which is told and never made the valid one', async () => {
    for (const [copy, secret] of [
      [newRecoveryKey.keyFile, R1],
      [newPassphrase, P1],
    ] as const) {
      const old = await opened(copy, first.keyFile, secret);
      expect(old).toMatchObject({ notice: 'secret-replaced', keyFile: undefined });
    }
  });

  it('ENC-02: does not lock out who only remembers the older passphrase', async () => {
    const project = keeping(newPassphrase);
    const file = valueOf(
      await changePassphrase(startWorker, project, first.keyFile, P1, P3.passphrase),
    );
    expect(file.passphrase.revision).toBe(3);
    for (const copy of [newPassphrase, file]) {
      expect((await opened(copy, file, P3)).keyFile).toEqual(file);
    }
  });
});

describe('the copy of this device', () => {
  it('ENC-01: opens a project whose key file was made unusable', async () => {
    const { keyFile } = first;
    for (const file of [
      { ...keyFile, epoch: 7 },
      { ...keyFile, passphrase: { ...keyFile.passphrase, passes: 1 } },
      { ...keyFile, passphrase: { ...keyFile.passphrase, wrappedKey: '00'.repeat(48) } },
    ]) {
      expect(await opened(keyFile, file, P1)).toMatchObject({ notice: 'damaged', keyFile });
    }
  });

  it('ENC-01: counts for nothing if it is damaged itself', async () => {
    const { keyFile } = first;
    const recoveryKey = { ...keyFile.recoveryKey, revision: 99 };
    const project = keeping({ ...keyFile, recoveryKey });
    expect(valueOf(await unlock(startWorker, project, keyFile, P1))).toMatchObject({
      notice: undefined,
      keyFile,
    });
  });

  it('ENC-01: is not tried when it says the same as the file', async () => {
    const start = vi.fn(startWorker);
    const wrong = { passphrase: 'a guess' };
    await unlock(start, keeping(first.keyFile), structuredClone(first.keyFile), wrong);
    expect(start).toHaveBeenCalledTimes(1);
  });
});
