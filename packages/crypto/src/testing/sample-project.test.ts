import { expect, it } from 'vitest';
import { open } from '../envelope.ts';
import { readKeyFile } from '../key-file.ts';
import { unlock } from '../unlock.ts';
import { argon2idHere } from './derivation-workers.ts';
import { sampleProject } from './sample-project.ts';

it('ENC-01: the sample for the reference decryptor is a project that this package opens', async () => {
  const { files, contents, typedPassphrase, recoveryKey } = await sampleProject();
  const projectId = 'prj-0sample0';
  const [name = ''] = [...files.keys()].filter((path) => path.startsWith('.scholion/keys/'));
  const keyFile = readKeyFile(files.get(name) ?? new Uint8Array());
  if (!keyFile.ok) throw new Error(keyFile.error.code);
  const project = { projectId, known: undefined };
  for (const secret of [{ passphrase: typedPassphrase }, { recoveryKey }]) {
    const opened = await unlock(argon2idHere, project, keyFile.value, secret);
    if (!opened.ok) throw new Error(opened.error.code);
    expect(opened.value.notices).toEqual([]);
    const change = files.get('.scholion/changes/chg-0sample0.json') ?? new Uint8Array();
    const place = { projectId, kind: 'change-set', name: 'changes/chg-0sample0.json' } as const;
    expect(await open(opened.value.key, place, change)).toEqual({
      ok: true,
      value: contents.get(place.name),
    });
  }
  // Five keys from a passphrase, 21 passes over 128 MiB together, where a test of one key has 30 s.
  // CI, whose machines share their cores with every other package's tests, took 19 to over 30 s.
}, 120_000);
