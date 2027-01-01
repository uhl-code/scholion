// From a passphrase to the key that wraps a project key (docs/tech/encryption.md#cryptography).
// Every derivation runs in a fresh worker that is ended right after it: that frees the 128 MiB and
// whatever Argon2id left in them.
import {
  ARGON2ID_SALT_BYTES,
  type Argon2idParameters,
  calibratedPasses,
  LANES,
  MAX_CALIBRATED_PASSES,
  MEMORY_KIB,
  MIN_PASSES,
  type Timing,
  withinLimits,
} from './argon2id-parameters.ts';
import type { DerivationAnswer, DerivationRequest, WrappingUse } from './argon2id-protocol.ts';
import { passphraseBytes } from './passphrase.ts';
import { failure, type Result, success } from './result.ts';

/** The part of `Worker` used here. */
export interface DerivationWorker {
  postMessage(request: DerivationRequest, transfer: ArrayBuffer[]): void;
  addEventListener(
    type: 'message' | 'messageerror' | 'error',
    listener: (event: { readonly data?: unknown; readonly message?: string }) => void,
  ): void;
  terminate(): void;
}

/**
 * Starts a fresh worker that runs `@scholion/crypto/argon2id-worker`. The app does this, because
 * only its bundler knows the worker's URL and only its Trusted Types policy may allow it.
 */
export type StartWorker = () => DerivationWorker;

export type DerivationError =
  | { readonly code: 'empty-passphrase' }
  /** Outside the limits, as only a tampered or a newer file has them; not a wrong passphrase. */
  | { readonly code: 'unsupported-parameters' }
  /** Argon2id did not run: no WebAssembly, no memory for it, no worker, no answer. */
  | { readonly code: 'derivation-failed'; readonly reason: string };

/** Far more than the limits of the parameters take on a slow device. */
const TIMEOUT_MS = 60_000;

/** The key that a passphrase gives with these parameters; whether it fits, only its use shows. */
export async function passphraseKey(
  startWorker: StartWorker,
  passphrase: string,
  parameters: Argon2idParameters,
  uses: readonly WrappingUse[],
): Promise<Result<CryptoKey, DerivationError>> {
  if (!withinLimits(parameters)) return failure({ code: 'unsupported-parameters' });
  const bytes = passphraseBytes(passphrase);
  if (bytes.length === 0) return failure({ code: 'empty-passphrase' });
  const derived = await derive(startWorker, { passphrase: bytes, parameters, uses });
  return derived.ok ? success(derived.value.key) : derived;
}

/** Parameters for a new passphrase: a fresh salt, and the passes this device does in a second. */
export async function newParameters(
  startWorker: StartWorker,
): Promise<Result<Argon2idParameters, DerivationError>> {
  const parameters = (count: number): Argon2idParameters => ({
    memoryKiB: MEMORY_KIB,
    passes: count,
    lanes: LANES,
    salt: crypto.getRandomValues(new Uint8Array(ARGON2ID_SALT_BYTES)),
  });
  let passes = 0;
  // One slow start, such as the first load of the worker, must not weaken a passphrase for good.
  for (let run = 0; run < 2 && passes < MAX_CALIBRATED_PASSES; run += 1) {
    const measured = await derive(startWorker, {
      passphrase: Uint8Array.of(0),
      parameters: parameters(MIN_PASSES),
      uses: ['encrypt'],
    });
    if (!measured.ok) return measured;
    passes = Math.max(passes, calibratedPasses(measured.value));
  }
  return success(parameters(passes));
}

async function derive(
  startWorker: StartWorker,
  request: DerivationRequest,
): Promise<Result<Timing & { readonly key: CryptoKey }, DerivationError>> {
  let worker: DerivationWorker | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const start = performance.now();
    const started = startWorker();
    worker = started;
    const answer = await new Promise<DerivationAnswer>((resolve) => {
      started.addEventListener('message', ({ data }) => {
        resolve(data as DerivationAnswer);
      });
      started.addEventListener('messageerror', () => {
        resolve({ error: 'the key could not be received' });
      });
      started.addEventListener('error', ({ message }) => {
        resolve({ error: message ?? 'the worker failed' });
      });
      timer = setTimeout(() => {
        resolve({ error: `no answer within ${String(TIMEOUT_MS / 1_000)} s` });
      }, TIMEOUT_MS);
      started.postMessage(request, [request.passphrase.buffer]);
    });
    const totalMs = performance.now() - start;
    if ('error' in answer) return failure({ code: 'derivation-failed', reason: answer.error });
    return success({ ...answer, totalMs });
  } catch (error) {
    return failure({ code: 'derivation-failed', reason: String(error) });
  } finally {
    clearTimeout(timer);
    worker?.terminate();
    // Empty once it has moved to the worker, which overwrites it there.
    if (request.passphrase.length > 0) request.passphrase.fill(0);
  }
}
