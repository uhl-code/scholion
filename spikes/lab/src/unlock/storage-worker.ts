// Stands in for the storage worker of the app, which alone holds the keys: it starts the Argon2id
// worker of packages/crypto itself and works with the key it gets back (M00-09h, ADR-0012).
import {
  type DerivationWorker,
  hasKeyIdentifier,
  open,
  type ProjectKey,
  seal,
  unlock,
} from '@scholion/crypto';
import argon2idUrl from '@scholion/crypto/argon2id-worker?worker&url';
import { trustedWorkerUrl } from '../shared/worker-url.ts';
import { DERIVATIONS, KEY_FILES, KEY_IDENTIFIER, PASSPHRASE, PROJECT_ID, SALT } from './known.ts';
import type { Answer, Answers, Question } from './protocol.ts';

/** The part of a dedicated worker's scope used here (the lab's types are those of a page). */
interface WorkerScope {
  addEventListener: (type: 'message', listener: (event: MessageEvent<Question>) => void) => void;
  postMessage: (message: Answer) => void;
}
const scope = globalThis as unknown as WorkerScope;

type DerivationRequest = Parameters<DerivationWorker['postMessage']>[0];

const scriptUrl = trustedWorkerUrl(argon2idUrl);
const startArgon2id = (): Worker => new Worker(scriptUrl, { type: 'module' });

let projectKey: ProjectKey | undefined;

async function unlockProject(passes: number): Promise<Answers['unlock']> {
  const keyFile = KEY_FILES.find(({ passphrase }) => passphrase.passes === passes);
  if (keyFile === undefined) throw new RangeError(`no key file with ${String(passes)} passes`);
  // A device that has opened the project before, as nearly always.
  const known = { identifier: KEY_IDENTIFIER, copy: keyFile };
  const project = { projectId: PROJECT_ID, known };
  const start = performance.now();
  const opened = await unlock(startArgon2id, project, keyFile, { passphrase: PASSPHRASE });
  const totalMs = performance.now() - start;
  if (!opened.ok) throw new Error(JSON.stringify(opened.error));
  const { key, notices } = opened.value;
  if (notices.length > 0) throw new Error(`the key file is not as written: ${notices.join()}`);
  if (!(await hasKeyIdentifier(key, PROJECT_ID, KEY_IDENTIFIER))) throw new Error('a wrong key');
  projectKey = key;
  return { totalMs };
}

/** Asks the Argon2id worker directly, since packages/crypto refuses any memory but its own. */
async function derive(memoryKiB: number, passes: number): Promise<Answers['derive']> {
  const expected = DERIVATIONS.find(
    (known) => known.memoryKiB === memoryKiB && known.passes === passes,
  );
  if (expected === undefined) throw new RangeError('no known key for these parameters');
  const passphrase = new TextEncoder().encode(PASSPHRASE);
  const parameters = { memoryKiB, passes, lanes: 1, salt: fromHex(SALT) };
  const request: DerivationRequest = { passphrase, parameters, uses: ['encrypt'] };
  const start = performance.now();
  const worker = startArgon2id();
  try {
    const { key, deriveMs } = await answerOf(worker, request);
    const totalMs = performance.now() - start;
    const iv = new Uint8Array(12);
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new Uint8Array(1));
    if (toHex(sealed) !== expected.sealed) throw new Error('a wrong key');
    return { totalMs, deriveMs };
  } finally {
    worker.terminate();
  }
}

function answerOf(
  worker: Worker,
  request: DerivationRequest,
): Promise<{ readonly key: CryptoKey; readonly deriveMs: number }> {
  return new Promise((resolve, reject) => {
    worker.addEventListener('message', ({ data }: MessageEvent<Record<string, unknown>>) => {
      const { key, deriveMs, error } = data;
      if (key instanceof CryptoKey && typeof deriveMs === 'number') resolve({ key, deriveMs });
      else reject(new Error(String(error)));
    });
    worker.addEventListener('messageerror', () => {
      reject(new Error('the key could not be received'));
    });
    worker.addEventListener('error', ({ message }) => {
      reject(new Error(message || 'the worker failed'));
    });
    worker.postMessage(request, [request.passphrase.buffer]);
  });
}

async function sealFiles(bytes: number, files: number): Promise<Answers['seal']> {
  const key = projectKey;
  if (key === undefined) throw new Error('unlock first');
  const content = new Uint8Array(bytes).map((_, index) => index % 251);
  const place = (index: number): Parameters<typeof seal>[1] => ({
    projectId: PROJECT_ID,
    kind: 'update',
    name: `sync/dev-0000lab0/1-${String(index)}.loro`,
  });
  const eachMs: number[] = [];
  let last = content;
  for (let index = 0; index < files; index += 1) {
    const start = performance.now();
    last = await seal(key, place(index), content);
    eachMs.push(performance.now() - start);
  }
  const back = await open(key, place(files - 1), last);
  if (!back.ok || toHex(back.value) !== toHex(content)) throw new Error('a file does not open');
  return { eachMs };
}

function answer(question: Question): Promise<Answers[keyof Answers]> {
  switch (question.kind) {
    case 'unlock':
      return unlockProject(question.passes);
    case 'derive':
      return derive(question.memoryKiB, question.passes);
    case 'seal':
      return sealFiles(question.bytes, question.files);
  }
}

const fromHex = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

const toHex = (bytes: ArrayBuffer | Uint8Array<ArrayBuffer>): string =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

scope.addEventListener('message', ({ data }) => {
  answer(data).then(
    (message) => {
      scope.postMessage(message);
    },
    (error: unknown) => {
      scope.postMessage({ error: String(error) });
    },
  );
});
