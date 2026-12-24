// The Argon2id worker as Vitest's browser mode builds it.
import type { DerivationWorker } from '../passphrase-key.ts';

export function startArgon2idWorker(): DerivationWorker {
  return new Worker(new URL('../argon2id-worker.ts', import.meta.url), { type: 'module' });
}
