// The worker's side of the storage: answers the page's questions with an adapter
// (docs/tech/architecture.md#threads-and-workers).
import type { VaultFS } from './storage.ts';
import type { Answer, AnswerTo, Method, Question } from './storage-protocol.ts';

/** The part of a dedicated worker's scope used here (the package's types are those of a page). */
export interface StorageWorkerScope {
  addEventListener(type: 'message', listener: (event: MessageEvent<Question>) => void): void;
  postMessage(message: Answer, transfer: Transferable[]): void;
}

export function serveStorage(scope: StorageWorkerScope, fs: VaultFS): void {
  // Each question has the arguments of its method, which the compiler loses in the union of all.
  type Call = (...args: Question['args']) => Promise<AnswerTo<Method>>;
  const calls = fs as unknown as Readonly<Record<Method, Call>>;
  const ask = async ({ method, args }: Question): Promise<AnswerTo<Method>> =>
    calls[method](...args);
  scope.addEventListener('message', ({ data: question }) => {
    const { id } = question;
    ask(question).then(
      (answer) => {
        scope.postMessage({ id, answer }, bytesIn(answer));
      },
      (error: unknown) => {
        scope.postMessage({ id, exception: String(error) }, []);
      },
    );
  });
}

/** The content of a file goes over to the page without a copy. */
function bytesIn(answer: AnswerTo<Method>): Transferable[] {
  return typeof answer === 'object' && answer.ok && answer.value instanceof Uint8Array
    ? [answer.value.buffer]
    : [];
}
