// The life of a project key in each engine, with the real Argon2id worker.
import { expect, it } from 'vitest';
// Only the worker needs this file; imported here, Vite finds hash-wasm before the tests start
// instead of reloading the page in the middle of one.
import './argon2id.ts';
import { open, seal } from './envelope.ts';
import { keyIdentifier } from './names.ts';
import type { Result } from './result.ts';
import { startArgon2idWorker } from './testing/argon2id-worker.ts';
import { contentOfLength, PLACE } from './testing/files.ts';
import { KEY_FILES } from './testing/vectors.ts';
import { changePassphrase, createProjectKey, replaceRecoveryKey, unlock } from './unlock.ts';

const { projectId } = PLACE;
const FIRST = { passphrase: 'the first passphrase' };
const SECOND = { passphrase: 'the second passphrase' };

function valueOf<Value>(result: Result<Value, { readonly code: string }>): Value {
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

it('ENC-02: a project opens with its passphrase and recovery key, also after both have changed', async () => {
  const start = startArgon2idWorker;
  const created = valueOf(await createProjectKey(start, projectId, FIRST.passphrase));
  const identifier = await keyIdentifier(created.key, projectId);
  let project = { projectId, known: { identifier, copy: created.keyFile } };
  const file = await seal(created.key, PLACE, contentOfLength(1_000));

  const changed = valueOf(
    await changePassphrase(start, project, created.keyFile, FIRST, SECOND.passphrase),
  );
  const { keyFile, recoveryKey } = valueOf(
    await replaceRecoveryKey(start, project, changed, SECOND),
  );

  project = { projectId, known: { identifier, copy: keyFile } };

  for (const secret of [SECOND, { recoveryKey }]) {
    const { key, notice } = valueOf(await unlock(start, project, keyFile, secret));
    expect(notice).toBeUndefined();
    expect(valueOf(await open(key, PLACE, file))).toEqual(contentOfLength(1_000));
  }
  for (const old of [FIRST, { recoveryKey: created.recoveryKey }]) {
    expect(await unlock(start, project, keyFile, old)).toEqual({
      ok: false,
      error: { code: 'not-opened' },
    });
  }
}, 60_000);

it.each(KEY_FILES)(
  'ENC-01: the key file of the fixed vector opens with its passphrase: $comment',
  async ({ projectId: id, passphrase, keyFile: { content }, keyIdentifier: identifier }) => {
    const project = { projectId: id, known: { identifier, copy: undefined } };
    const opened = await unlock(startArgon2idWorker, project, content, { passphrase });
    expect(valueOf(opened)).toMatchObject({ notice: undefined, keyFile: content });
  },
  30_000,
);
