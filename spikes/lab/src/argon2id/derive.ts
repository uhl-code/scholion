// One derivation in a worker of its own.
import workerUrl from './worker.ts?worker&url';
import type { Answer, Derived, Request } from './protocol.ts';

/** The part of Trusted Types used here (not in TypeScript's DOM types). */
interface TrustedTypes {
  createPolicy: (
    name: string,
    rules: { readonly createScriptURL: (url: string) => string },
  ) => { readonly createScriptURL: (url: string) => unknown };
}

/** The one policy name the lab's headers allow (public/_headers). */
const POLICY = 'lab-worker';
const { trustedTypes } = globalThis as { trustedTypes?: TrustedTypes };

/**
 * Where a browser enforces Trusted Types, `new Worker` takes only a URL from a named policy; this
 * one passes the URL of this worker and no other. Elsewhere the plain URL is right. Created when
 * the page loads, so that no later script can take the name with a rule of its own.
 */
const scriptUrl = (trustedTypes
  ?.createPolicy(POLICY, {
    createScriptURL: (url) => {
      if (url !== workerUrl) throw new TypeError(`${POLICY} refuses ${url}`);
      return url;
    },
  })
  .createScriptURL(workerUrl) ?? workerUrl) as string;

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
