// Stands in for the storage worker, which owns the keys: it derives one in a worker of its own and
// reports what it can do with it.
import type { Argon2idParameters } from '../argon2id-parameters.ts';
import { passphraseKey } from '../passphrase-key.ts';
import { startArgon2idWorker } from './argon2id-worker.ts';

export interface OuterRequest {
  readonly passphrase: string;
  readonly parameters: Argon2idParameters;
}

interface WorkerScope {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<OuterRequest>) => void,
  ) => void;
  postMessage: (message: unknown) => void;
}
const scope = globalThis as unknown as WorkerScope;

async function sealWithDerivedKey({ passphrase, parameters }: OuterRequest): Promise<unknown> {
  const derived = await passphraseKey(startArgon2idWorker, passphrase, parameters, ['encrypt']);
  if (!derived.ok) return derived.error;
  const iv = new Uint8Array(12);
  return crypto.subtle.encrypt({ name: 'AES-GCM', iv }, derived.value, new Uint8Array(1));
}

scope.addEventListener('message', ({ data }) => {
  void sealWithDerivedKey(data).then(scope.postMessage.bind(scope), (error: unknown) => {
    scope.postMessage(String(error));
  });
});
