// Derives one key with one build and reports how long loading and deriving took.
import { LOAD } from './builds.ts';
import type { Answer, Request } from './protocol.ts';

/** The part of a dedicated worker's scope used here (the lab's types are those of a page). */
interface WorkerScope {
  addEventListener: (type: 'message', listener: (event: MessageEvent<Request>) => void) => void;
  postMessage: (message: Answer) => void;
}
const scope = globalThis as unknown as WorkerScope;

const hex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function answer({ build, input }: Request): Promise<Answer> {
  try {
    const start = performance.now();
    const derive = await LOAD[build]();
    const loaded = performance.now();
    const tag = await derive(input);
    const derived = performance.now();
    return { tag: hex(tag), loadMs: loaded - start, deriveMs: derived - loaded };
  } catch (error) {
    return { error: String(error) };
  }
}

scope.addEventListener('message', ({ data }) => {
  void answer(data).then((message) => {
    scope.postMessage(message);
  });
});
