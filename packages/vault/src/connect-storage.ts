// The page's side of the storage worker: the same interface, answered by the worker
// (docs/tech/architecture.md#threads-and-workers).
import { failure } from '@scholion/crypto';
import type { VaultFS } from './storage.ts';
import type { Answer, AnswerTo, Method, Question } from './storage-protocol.ts';

/** The part of `Worker` used here. */
export interface StorageWorker {
  postMessage(question: Question, transfer: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<Answer>) => void): void;
  addEventListener(type: 'error' | 'messageerror', listener: () => void): void;
  terminate(): void;
}

export interface StorageConnection extends VaultFS {
  /** Ends the worker, also one that no longer answers, before another one is started. */
  close(): void;
}

interface Waiting {
  readonly resolve: (answer: never) => void;
  readonly reject: (error: Error) => void;
  /** The answer if the worker gives none any more. */
  readonly lost: AnswerTo<Method>;
}

const LOST = failure({ code: 'failed' } as const);

/**
 * Storage in the browser's private file system, through a worker that runs
 * `@scholion/vault/storage-worker`. The app starts it, because only its bundler knows the worker's
 * URL, and connects it at once, so that no error goes unheard. If the worker fails or is closed,
 * everything fails from then on, the calls that wait too: whether these were carried out, only the
 * storage can tell.
 */
export function connectStorage(worker: StorageWorker): StorageConnection {
  const waiting = new Map<number, Waiting>();
  let count = 0;
  let isLost = false;

  worker.addEventListener('message', ({ data }) => {
    const question = waiting.get(data.id);
    if (question === undefined) return;
    waiting.delete(data.id);
    if ('exception' in data) question.reject(new Error(`storage worker: ${data.exception}`));
    // It answers a question with what the protocol promises for its method.
    else question.resolve(data.answer as never);
  });
  const lose = (): void => {
    isLost = true;
    // An error does not end it. Going on, it could put an old file over what its successor writes.
    worker.terminate();
    for (const { resolve, lost } of waiting.values()) resolve(lost as never);
    waiting.clear();
  };
  worker.addEventListener('error', lose);
  worker.addEventListener('messageerror', lose);

  function ask<M extends Method>(
    method: M,
    args: Parameters<VaultFS[M]>,
    lost: AnswerTo<M>,
    transfer: Transferable[] = [],
  ): Promise<AnswerTo<M>> {
    if (isLost) return Promise.resolve(lost);
    return new Promise<AnswerTo<M>>((resolve, reject) => {
      count += 1;
      waiting.set(count, { resolve, reject, lost });
      worker.postMessage({ id: count, method, args }, transfer);
    });
  }

  return {
    kind: 'opfs',
    read: (path, maxBytes) => ask('read', [path, maxBytes], LOST),
    async write(path, data, mode) {
      // The caller keeps theirs. Without this copy the browser makes one of the whole buffer, of
      // which `data` may be a small part.
      const copy = data.slice();
      return ask('write', [path, copy, mode], LOST, [copy.buffer]);
    },
    list: (folder) => ask('list', [folder], LOST),
    remove: (path) => ask('remove', [path], LOST),
    rename: (from, to) => ask('rename', [from, to], LOST),
    tidy: (folder, time) => ask('tidy', [folder, time], LOST),
    persistence: () => ask('persistence', [], 'unknown'),
    close: lose,
  };
}
