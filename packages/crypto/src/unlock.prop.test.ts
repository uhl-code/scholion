// Two devices change passphrase and recovery key, a sync tool lets the last file win or brings an
// old one back, and someone damages it. No device may lose a secret without telling its user.
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import type { KeyFile, Method } from './key-file.ts';
import { keyIdentifier } from './names.ts';
import type { KnownProject, Secret } from './opening.ts';
import { parametersIgnored as startWorker } from './testing/derivation-workers.ts';
import { PLACE } from './testing/files.ts';
import {
  type Changed,
  changePassphrase,
  createProjectKey,
  replaceRecoveryKey,
  unlock,
  type Unlocked,
} from './unlock.ts';

/** Grows with `FC_NUM_RUNS`; a run takes about 9 ms, up to 76 in CI, where other packages are tested too. */
const TIMEOUT_MS = 5_000 + (fc.readConfigureGlobal().numRuns ?? 100) * 150;

const { projectId } = PLACE;
const created = await createProjectKey(startWorker, projectId, 'passphrase 0');
if (!created.ok) throw new Error(created.error.code);
const FIRST = created.value;
const identifier = await keyIdentifier(FIRST.key, projectId);

const device = fc.constantFrom(0, 1);
const method = fc.constantFrom<Method>('passphrase', 'recoveryKey');
const kind = <Kind extends string>(name: Kind): fc.Arbitrary<Kind> => fc.constant(name);
const step = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: kind('change'), device, method, current: method }) },
  { weight: 3, arbitrary: fc.record({ kind: kind('sync'), device }) },
  { weight: 3, arbitrary: fc.record({ kind: kind('unlock'), device, current: method }) },
  { weight: 1, arbitrary: fc.record({ kind: kind('old file'), device, age: fc.nat(9) }) },
  { weight: 1, arbitrary: fc.record({ kind: kind('old entry'), device, age: fc.nat(9), method }) },
  { weight: 1, arbitrary: fc.record({ kind: kind('damage'), device, method }) },
);

type Secrets = Readonly<Record<Method, Secret>>;

/** A device with its replica of the folder, its copy, and the secrets its user believes in. */
class Device {
  folder = FIRST.keyFile;
  copy = FIRST.keyFile;
  secrets: Secrets = {
    passphrase: { passphrase: 'passphrase 0' },
    recoveryKey: { recoveryKey: FIRST.recoveryKey },
  };

  get project(): KnownProject {
    return { projectId, known: { identifier, copy: this.copy } };
  }

  store(file: KeyFile, secrets: Secrets): void {
    this.folder = file;
    this.copy = file;
    this.secrets = secrets;
  }

  async unlock(current: Method): Promise<Unlocked> {
    const secret = this.secrets[current];
    const result = await unlock(startWorker, this.project, this.folder, secret);
    // The copy opens with what its user believes in, whatever became of the folder.
    if (!result.ok) throw new Error(result.error.code);
    return result.value;
  }
}

it(
  'ENC-02: no change is lost without a notice, and a stored file opens with both secrets',
  { timeout: TIMEOUT_MS },
  async () => {
    await fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 12 }), async (steps) => {
        const devices = [new Device(), new Device()] as const;
        const written = [FIRST.keyFile];
        /** The user's notebook: which secret belongs to which entry. */
        const notebook = new Map<string, Secret>([
          [FIRST.keyFile.passphrase.wrappedKey, devices[0].secrets.passphrase],
          [FIRST.keyFile.recoveryKey.wrappedKey, devices[0].secrets.recoveryKey],
        ]);
        const secretsOf = (file: KeyFile): Secrets => {
          const [passphrase, recoveryKey] = [
            notebook.get(file.passphrase.wrappedKey),
            notebook.get(file.recoveryKey.wrappedKey),
          ];
          if (passphrase === undefined || recoveryKey === undefined) {
            throw new Error('Vouched for an entry that nobody made.');
          }
          return { passphrase, recoveryKey };
        };

        for (const [number, each] of steps.entries()) {
          const own = devices[each.device === 0 ? 0 : 1];
          const other = devices[each.device === 0 ? 1 : 0];
          const old = written.at(-1 - ('age' in each ? each.age % written.length : 0));
          if (each.kind === 'sync') other.folder = own.folder;
          else if (each.kind === 'old file') own.folder = old ?? own.folder;
          else if (each.kind === 'old entry') {
            own.folder = { ...own.folder, [each.method]: old?.[each.method] };
          } else if (each.kind === 'damage') {
            const entry = { ...own.folder[each.method], wrappedKey: '00'.repeat(48) };
            own.folder = { ...own.folder, [each.method]: entry };
          } else {
            const { notices, keyFile } = await own.unlock(each.current);
            const before = own.secrets;
            if (notices.length === 0 && keyFile === undefined) throw new Error('Nothing to store.');
            if (keyFile !== undefined) {
              const secrets = secretsOf(keyFile);
              if (notices.length === 0) expect(secrets).toEqual(before);
              expect(secrets[each.current]).toEqual(before[each.current]);
              own.store(keyFile, secrets);
            }
            if (each.kind === 'unlock') continue;

            /** Stores the file and checks that nothing in it is new to the user without a notice. */
            const adopt = ({ keyFile: file, notices: told }: Changed): void => {
              const other = each.method === 'passphrase' ? 'recoveryKey' : 'passphrase';
              const reason = each.current === other ? 'secret-outdated' : 'other-replaced';
              const [secrets, believed] = [secretsOf(file), own.secrets];
              if (!told.includes(reason)) expect(secrets[other]).toEqual(believed[other]);
              own.store(file, secrets);
            };
            const secret = own.secrets[each.current];
            if (each.method === 'passphrase') {
              const passphrase = `passphrase ${String(number)} of ${String(each.device)}`;
              const { project, folder } = own;
              const file = await changePassphrase(startWorker, project, folder, secret, passphrase);
              if (!file.ok) throw new Error(file.error.code);
              notebook.set(file.value.keyFile.passphrase.wrappedKey, { passphrase });
              adopt(file.value);
            } else {
              const made = await replaceRecoveryKey(startWorker, own.project, own.folder, secret);
              if (!made.ok) throw new Error(made.error.code);
              const { keyFile: file, recoveryKey } = made.value;
              notebook.set(file.recoveryKey.wrappedKey, { recoveryKey });
              adopt(made.value);
            }
            written.push(own.folder);
          }
        }

        for (const { copy } of devices) {
          for (const secret of Object.values(secretsOf(copy))) {
            const project = { projectId, known: undefined };
            const result = await unlock(startWorker, project, copy, secret);
            expect(result).toMatchObject({ ok: true, value: { notices: [] } });
          }
        }
      }),
    );
  },
);
