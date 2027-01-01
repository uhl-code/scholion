// What the owner of the Argon2id worker does when it answers, fails or falls silent, with a
// stand-in for the worker. The real one runs in passphrase-key.browser.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Argon2idParameters } from './argon2id-parameters.ts';
import type { DerivationAnswer, DerivationRequest } from './argon2id-protocol.ts';
import { type DerivationWorker, newParameters, passphraseKey } from './passphrase-key.ts';
import { toHex } from './testing/vectors.ts';

type EventName = 'message' | 'messageerror' | 'error';
type Listener = (event: { data?: unknown; message?: string }) => void;

const KEY = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const UNLOCK: Argon2idParameters = {
  memoryKiB: 131_072,
  passes: 3,
  lanes: 1,
  salt: new Uint8Array(16).fill(5),
};

/** Notes what it is asked and does with it what the test says. */
class StandIn implements DerivationWorker {
  readonly #listeners = new Map<EventName, Listener>();
  readonly #onRequest: (worker: StandIn, request: DerivationRequest) => void;
  terminated = false;
  constructor(onRequest: (worker: StandIn, request: DerivationRequest) => void) {
    this.#onRequest = onRequest;
  }
  addEventListener(type: EventName, listener: Listener): void {
    this.#listeners.set(type, listener);
  }
  postMessage(request: DerivationRequest, transfer: ArrayBuffer[]): void {
    this.#onRequest(this, structuredClone(request, { transfer }));
  }
  terminate(): void {
    this.terminated = true;
  }
  emit(type: EventName, event: Parameters<Listener>[0] = {}): void {
    this.#listeners.get(type)?.(event);
  }
}

let started: StandIn[] = [];
let requests: DerivationRequest[] = [];

function workers(onRequest: (worker: StandIn) => void): () => StandIn {
  return () => {
    const worker = new StandIn((self, request) => {
      requests.push(request);
      onRequest(self);
    });
    started.push(worker);
    return worker;
  };
}

function answering(answer: DerivationAnswer): () => StandIn {
  return workers((worker) => {
    worker.emit('message', { data: answer });
  });
}

const failed = (reason: string): unknown => ({
  ok: false,
  error: { code: 'derivation-failed', reason },
});

beforeEach(() => {
  started = [];
  requests = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  expect(started.every(({ terminated }) => terminated)).toBe(true);
});

describe('the key of a passphrase', () => {
  it('ENC-01: comes from a worker that is ended right after its answer', async () => {
    const start = answering({ key: KEY, deriveMs: 1 });
    const uses = ['encrypt'] as const;
    expect(await passphraseKey(start, 'Mu\u0308nchen ', UNLOCK, uses)).toEqual({
      ok: true,
      value: KEY,
    });
    expect(started).toHaveLength(1);
    expect(requests).toEqual([
      { passphrase: new TextEncoder().encode('München'), parameters: UNLOCK, uses: ['encrypt'] },
    ]);
  });

  it('ENC-01: refuses weakened and oversized parameters before a worker starts', async () => {
    const start = answering({ key: KEY, deriveMs: 1 });
    for (const changed of [{ passes: 2 }, { passes: 17 }, { memoryKiB: 65_536 }, { lanes: 4 }]) {
      expect(await passphraseKey(start, 'x', { ...UNLOCK, ...changed }, ['encrypt'])).toEqual({
        ok: false,
        error: { code: 'unsupported-parameters' },
      });
    }
    expect(started).toEqual([]);
  });

  it('ENC-02: nothing but spaces is refused before a worker starts', async () => {
    const start = answering({ key: KEY, deriveMs: 1 });
    expect(await passphraseKey(start, ' \u00A0', UNLOCK, ['encrypt'])).toEqual({
      ok: false,
      error: { code: 'empty-passphrase' },
    });
    expect(started).toEqual([]);
  });

  it.each(['two\twords', 'half \uD83D', 'not yet \u{E0FFF}'])(
    'ENC-02: tries an entered passphrase that could not be set here: %j',
    async (typed) => {
      const start = answering({ key: KEY, deriveMs: 1 });
      expect((await passphraseKey(start, typed, UNLOCK, ['encrypt'])).ok).toBe(true);
      expect(started).toHaveLength(1);
    },
  );

  it('ENC-01: a derivation that fails is never taken for a wrong passphrase', async () => {
    const derive = (start: () => DerivationWorker): Promise<unknown> =>
      passphraseKey(start, 'x', UNLOCK, ['encrypt']);
    expect(await derive(answering({ error: 'RangeError: out of memory' }))).toEqual(
      failed('RangeError: out of memory'),
    );
    const refused = workers((worker) => {
      worker.emit('error', { message: 'blocked' });
    });
    expect(await derive(refused)).toEqual(failed('blocked'));
    const silent = workers((worker) => {
      worker.emit('error');
    });
    expect(await derive(silent)).toEqual(failed('the worker failed'));
    const unreadable = workers((worker) => {
      worker.emit('messageerror');
    });
    expect(await derive(unreadable)).toEqual(failed('the key could not be received'));
  });

  it('ENC-01: without a worker the passphrase is overwritten and the failure returned', async () => {
    const encode = vi.spyOn(TextEncoder.prototype, 'encode');
    const none = (): DerivationWorker => {
      throw new Error('no workers here');
    };
    expect(await passphraseKey(none, 'secret', UNLOCK, ['encrypt'])).toEqual(
      failed('Error: no workers here'),
    );
    expect(encode).toHaveBeenCalledExactlyOnceWith('secret');
    expect(encode).toHaveReturnedWith(new Uint8Array(6));
  });

  it('ENC-01: a worker that ends without a word is given up after a minute', async () => {
    vi.useFakeTimers();
    const derived = passphraseKey(
      workers(() => undefined),
      'x',
      UNLOCK,
      ['encrypt'],
    );
    await vi.advanceTimersByTimeAsync(59_999);
    expect(started[0]?.terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await derived).toEqual(failed('no answer within 60 s'));
  });
});

describe('the parameters for a new passphrase', () => {
  // 600 ms to derive are 200 ms for each pass; the rest is the start of the worker.
  it.each([
    ['one run is enough for the most passes', [[200, 150]], 5],
    [
      'a slow first start does not count',
      [
        [1_400, 600],
        [700, 600],
      ],
      4,
    ],
    [
      'nor does a slow second one',
      [
        [700, 600],
        [1_400, 600],
      ],
      4,
    ],
    [
      'a device that is slow twice gets the least',
      [
        [1_400, 600],
        [1_400, 600],
      ],
      3,
    ],
  ] as const)('ENC-01: follow from runs with 3 passes: %s', async (_, runs, passes) => {
    vi.useFakeTimers();
    const start = workers((worker) => {
      const [totalMs, deriveMs] = runs[started.length - 1] ?? [0, 0];
      setTimeout(() => {
        worker.emit('message', { data: { key: KEY, deriveMs } });
      }, totalMs);
    });
    const measuring = newParameters(start);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await measuring).toMatchObject({
      ok: true,
      value: { memoryKiB: 131_072, passes, lanes: 1 },
    });
    expect(requests.map(({ parameters }) => parameters.passes)).toEqual(runs.map(() => 3));
  });

  it('ENC-01: have 16 random bytes of salt, new every time', async () => {
    const start = answering({ key: KEY, deriveMs: 300 });
    const salts = new Set<string>();
    for (let count = 0; count < 100; count += 1) {
      const parameters = await newParameters(start);
      if (parameters.ok) salts.add(toHex(parameters.value.salt));
    }
    for (const { parameters } of requests) salts.add(toHex(parameters.salt));
    expect(salts.size).toBe(200);
    expect([...salts].every((salt) => salt.length === 32)).toBe(true);
  });

  it('ENC-01: do not exist where Argon2id cannot run', async () => {
    expect(await newParameters(answering({ error: 'no WebAssembly' }))).toEqual(
      failed('no WebAssembly'),
    );
  });
});
