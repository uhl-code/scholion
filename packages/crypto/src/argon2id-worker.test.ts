// What the worker leaves behind and hands out, with a stand-in for its scope and for hash-wasm. In
// a real worker nobody can look (passphrase-key.browser.test.ts).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stretch } from './argon2id.ts';
import type { DerivationAnswer, DerivationRequest, WrappingUse } from './argon2id-protocol.ts';

vi.mock('./argon2id.ts', () => ({ stretch: vi.fn() }));

let listener: (event: { data: DerivationRequest }) => void;

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal('addEventListener', (_: string, listen: typeof listener) => {
    listener = listen;
  });
  await import('./argon2id-worker.ts');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function ask(uses: readonly WrappingUse[]): {
  passphrase: DerivationRequest['passphrase'];
  answer: Promise<DerivationAnswer>;
} {
  const passphrase = new Uint8Array(6).fill(1);
  const parameters = { memoryKiB: 131_072, passes: 3, lanes: 1, salt: new Uint8Array(16) };
  const answer = new Promise<DerivationAnswer>((resolve) => {
    vi.stubGlobal('postMessage', resolve);
  });
  listener({ data: { passphrase, parameters, uses } });
  return { passphrase, answer };
}

it('ENC-01: the worker overwrites passphrase and output and answers with the key object', async () => {
  const output = new Uint8Array(32).fill(2);
  vi.mocked(stretch).mockResolvedValueOnce(output);
  const { passphrase, answer } = ask(['encrypt']);
  const given = await answer;
  expect(Object.keys(given)).toEqual(['key', 'deriveMs']);
  expect('key' in given && given.key.extractable).toBe(false);
  expect(output).toEqual(new Uint8Array(32));
  expect(passphrase).toEqual(new Uint8Array(6));
});

it('ENC-01: the worker overwrites both after a failure too', async () => {
  const output = new Uint8Array(32).fill(2);
  vi.mocked(stretch).mockResolvedValueOnce(output);
  const refused = ask(['sign' as WrappingUse]);
  expect(Object.keys(await refused.answer)).toEqual(['error']);
  expect(output).toEqual(new Uint8Array(32));
  expect(refused.passphrase).toEqual(new Uint8Array(6));

  vi.mocked(stretch).mockRejectedValueOnce(new RangeError('out of memory'));
  const failed = ask(['encrypt']);
  expect(await failed.answer).toEqual({ error: 'RangeError: out of memory' });
  expect(failed.passphrase).toEqual(new Uint8Array(6));
});

it('ENC-01: the worker says so when it cannot pass on the key', async () => {
  vi.mocked(stretch).mockResolvedValueOnce(new Uint8Array(32));
  const { answer } = ask(['encrypt']);
  const said: DerivationAnswer[] = [];
  vi.stubGlobal('postMessage', (message: DerivationAnswer) => {
    said.push(message);
    if ('key' in message) throw new DOMException('no key wrapping', 'DataCloneError');
  });
  void answer;
  await vi.waitFor(() => {
    expect(said).toHaveLength(2);
  });
  expect(said[1]).toEqual({ error: 'DataCloneError: no key wrapping' });
});
