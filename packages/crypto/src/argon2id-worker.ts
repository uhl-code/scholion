// The worker that turns a passphrase into a key. The app builds and starts it (see StartWorker).
import { stretch } from './argon2id.ts';
import type { DerivationAnswer, DerivationRequest } from './argon2id-protocol.ts';

/** The part of a dedicated worker's scope used here (the package's types are those of a page). */
interface WorkerScope {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<DerivationRequest>) => void,
  ) => void;
  postMessage: (message: DerivationAnswer) => void;
}
const scope = globalThis as unknown as WorkerScope;

async function answer({
  passphrase,
  parameters,
  uses,
}: DerivationRequest): Promise<DerivationAnswer> {
  try {
    const start = performance.now();
    const raw = await stretch(passphrase, parameters);
    const deriveMs = performance.now() - start;
    try {
      const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, uses);
      return { key, deriveMs };
    } finally {
      raw.fill(0);
    }
  } catch (error) {
    return { error: String(error) };
  } finally {
    passphrase.fill(0);
  }
}

scope.addEventListener('message', ({ data }) => {
  void answer(data).then((message) => {
    try {
      scope.postMessage(message);
    } catch (error) {
      // An engine that cannot pass on the key; unsaid, its owner would wait for the timeout.
      scope.postMessage({ error: String(error) });
    }
  });
});
