// One derivation in a worker of its own.
import workerUrl from './worker.ts?worker&url';
import { trustedWorkerUrl } from '../shared/worker-url.ts';
import type { Answer, Derived, Request } from './protocol.ts';

const scriptUrl = trustedWorkerUrl(workerUrl);

export interface Timed extends Derived {
  /** Seen from the page: from starting the worker to its answer, what a user waits for. */
  readonly totalMs: number;
}

export type DeriveInWorker = (request: Request) => Promise<Timed>;

/** A worker whose memory runs out may end without a word; the slowest build needs far less. */
const TIMEOUT_MS = 60_000;

export const deriveInWorker: DeriveInWorker = async (request) => {
  const start = performance.now();
  const worker = new Worker(scriptUrl, { type: 'module' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = await new Promise<Answer>((resolve, reject) => {
      worker.addEventListener('message', ({ data }: MessageEvent<Answer>) => {
        resolve(data);
      });
      worker.addEventListener('error', (event) => {
        reject(new Error(`the worker failed: ${event.message || 'no reason given'}`));
      });
      timer = setTimeout(() => {
        reject(new Error(`no answer within ${String(TIMEOUT_MS / 1000)} s`));
      }, TIMEOUT_MS);
      worker.postMessage(request);
    });
    const totalMs = performance.now() - start;
    if ('error' in answer) throw new Error(answer.error);
    return { ...answer, totalMs };
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
};
