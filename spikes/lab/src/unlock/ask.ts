// The page's side of its storage worker: one worker for the whole visit, as in the app.
import storageWorkerUrl from './storage-worker.ts?worker&url';
import { trustedWorkerUrl } from '../shared/worker-url.ts';
import type { Answer, Ask } from './protocol.ts';

/** Ten passes take a second on a phone; no answer after this long means that a worker died. */
const TIMEOUT_MS = 60_000;

const scriptUrl = trustedWorkerUrl(storageWorkerUrl);

/** Starts the storage worker. Asks only one question at a time. */
export function startStorageWorker(): Ask {
  const worker = new Worker(scriptUrl, { type: 'module' });
  let settle: (answer: Answer) => void = () => undefined;
  worker.addEventListener('message', ({ data }: MessageEvent<Answer>) => {
    settle(data);
  });
  worker.addEventListener('error', ({ message }) => {
    settle({ error: `the storage worker failed: ${message || 'no reason given'}` });
  });
  return async (question) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const answer = await new Promise<Answer>((resolve) => {
        settle = resolve;
        timer = setTimeout(() => {
          resolve({ error: `no answer within ${String(TIMEOUT_MS / 1000)} s` });
        }, TIMEOUT_MS);
        worker.postMessage(question);
      });
      if ('error' in answer) throw new Error(answer.error);
      // The worker answers a question with what the protocol promises for its kind.
      return answer as never;
    } finally {
      clearTimeout(timer);
    }
  };
}
