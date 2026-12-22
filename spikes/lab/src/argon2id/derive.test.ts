// What derive.ts does when a worker answers, fails or falls silent, with a stand-in for Worker.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Answer } from './protocol.ts';
import { UNLOCK } from './vectors.ts';

vi.mock('./worker.ts?worker&url', () => ({ default: '/worker.js' }));

type Listener = (event: { data?: Answer; message?: string }) => void;

/** Does with a request what the test says, and remembers how it was started and ended. */
class StandIn {
  static onRequest: (worker: StandIn) => void = () => undefined;
  static started: StandIn[] = [];
  readonly listeners = new Map<string, Listener>();
  readonly url: unknown;
  terminated = false;
  constructor(url: unknown) {
    this.url = url;
    StandIn.started.push(this);
  }
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, listener);
  }
  postMessage(): void {
    StandIn.onRequest(this);
  }
  terminate(): void {
    this.terminated = true;
  }
}

const REQUEST = { build: 'argon2id', input: UNLOCK.input } as const;
/** A fresh copy of the module, because it creates its Trusted Types policy when it loads. */
const derive = async (): Promise<typeof import('./derive.ts').deriveInWorker> =>
  (await import('./derive.ts')).deriveInWorker;

describe('one derivation in a worker of its own', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('Worker', StandIn);
    StandIn.started = [];
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    for (const worker of StandIn.started) expect(worker.terminated).toBe(true);
  });

  it('M00-09a returns the answer and ends the worker', async () => {
    StandIn.onRequest = (worker) =>
      worker.listeners.get('message')?.({ data: { tag: 'ab', loadMs: 1, deriveMs: 2 } });
    await expect((await derive())(REQUEST)).resolves.toMatchObject({ tag: 'ab', deriveMs: 2 });
    expect(StandIn.started.map(({ url }) => url)).toEqual(['/worker.js']);
  });

  it('M00-09a a worker that fails, with or without a reason, ends the wait', async () => {
    const run = await derive();
    StandIn.onRequest = (worker) => worker.listeners.get('error')?.({ message: 'out of memory' });
    await expect(run(REQUEST)).rejects.toThrow('the worker failed: out of memory');
    StandIn.onRequest = (worker) => worker.listeners.get('error')?.({});
    await expect(run(REQUEST)).rejects.toThrow('the worker failed: no reason given');
  });

  it('M00-09a a worker that ends without a word is given up after a minute', async () => {
    vi.useFakeTimers();
    StandIn.onRequest = () => undefined;
    const given = expect((await derive())(REQUEST)).rejects.toThrow('no answer within 60 s');
    await vi.advanceTimersByTimeAsync(60_000);
    await given;
  });

  it('M00-09a the Trusted Types policy passes the worker’s own URL and no other', async () => {
    const rules: ((url: string) => string)[] = [];
    vi.stubGlobal('trustedTypes', {
      createPolicy: (name: string, rule: { createScriptURL: (url: string) => string }) => {
        expect(name).toBe('lab-worker');
        rules.push(rule.createScriptURL);
        return { createScriptURL: (url: string) => ({ trusted: rule.createScriptURL(url) }) };
      },
    });
    StandIn.onRequest = (worker) =>
      worker.listeners.get('message')?.({ data: { tag: 'ab', loadMs: 1, deriveMs: 2 } });
    const run = await derive();
    await run(REQUEST);
    await run(REQUEST);
    // One policy for both workers: a second one of the same name would be refused.
    expect(rules).toHaveLength(1);
    expect(StandIn.started.map(({ url }) => url)).toEqual([
      { trusted: '/worker.js' },
      { trusted: '/worker.js' },
    ]);
    expect(() => rules[0]?.('https://elsewhere.example/worker.js')).toThrow('lab-worker refuses');
  });
});
