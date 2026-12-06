// AES-256-GCM with Web Crypto over 1 MiB: once as one call, and once as the 64 KiB segments of
// the file format (docs/tech/encryption.md#file-format-suite-1), one after another as a stream
// writes them. A first number for the budget "encrypting one update file ≤ 2 ms" (M00-09d).
import type { ResultTable } from '../shared/page.ts';
import { mibPerSecond, summarize, type Timing } from '../shared/stats.ts';

export interface AesGcmSettings {
  readonly bytes: number;
  readonly segmentBytes: number;
  readonly warmup: number;
  readonly runs: number;
}

export const AES_GCM_DEFAULTS: AesGcmSettings = {
  bytes: 1024 * 1024,
  segmentBytes: 64 * 1024,
  warmup: 5,
  runs: 50,
};

export interface AesGcmMode {
  readonly mode: 'one call' | 'segments';
  readonly segments: number;
  readonly encrypt: Timing;
  readonly decrypt: Timing;
  /** From the median. */
  readonly encryptMiBPerSecond: number | null;
  readonly decryptMiBPerSecond: number | null;
}

export interface AesGcmResults extends AesGcmSettings {
  readonly algorithm: 'AES-256-GCM';
  readonly modes: readonly AesGcmMode[];
}

export interface AesGcmEnvironment {
  readonly crypto: Crypto;
  readonly now: () => number;
  readonly progress?: (note: string) => void;
}

/** getRandomValues fills at most 65,536 bytes per call. */
const RANDOM_LIMIT = 65_536;
const PREFIX_BYTES = 7;

function randomBytes(crypto: Crypto, length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(length);
  for (let offset = 0; offset < length; offset += RANDOM_LIMIT) {
    crypto.getRandomValues(bytes.subarray(offset, Math.min(length, offset + RANDOM_LIMIT)));
  }
  return bytes;
}

function split(data: Uint8Array<ArrayBuffer>, size: number): Uint8Array<ArrayBuffer>[] {
  const pieces: Uint8Array<ArrayBuffer>[] = [];
  for (let offset = 0; offset < data.length; offset += size) {
    pieces.push(data.subarray(offset, Math.min(data.length, offset + size)));
  }
  return pieces;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index++) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

/**
 * The nonces of one file as the file format builds them: 7-byte prefix ‖ 32-bit segment counter ‖
 * last-segment flag. Every run encrypts a new "file" with a new random prefix, so that no nonce
 * repeats under the benchmark's one key.
 */
function fileNonces(crypto: Crypto, segments: number): Uint8Array<ArrayBuffer>[] {
  const prefix = randomBytes(crypto, PREFIX_BYTES);
  return Array.from({ length: segments }, (_, index) => {
    const nonce = new Uint8Array(PREFIX_BYTES + 5);
    nonce.set(prefix);
    new DataView(nonce.buffer).setUint32(PREFIX_BYTES, index);
    nonce[PREFIX_BYTES + 4] = index === segments - 1 ? 1 : 0;
    return nonce;
  });
}

interface Sealed {
  readonly iv: Uint8Array<ArrayBuffer>;
  readonly ciphertext: ArrayBuffer;
}

async function measureMode(
  mode: AesGcmMode['mode'],
  pieces: readonly Uint8Array<ArrayBuffer>[],
  key: CryptoKey,
  settings: AesGcmSettings,
  environment: AesGcmEnvironment,
): Promise<AesGcmMode> {
  const { crypto, now } = environment;
  let sealed: Sealed[] = [];

  const encrypt = async (): Promise<number> => {
    // Nonces are made before the clock starts: the file format derives them, it does not wait.
    const ivs = fileNonces(crypto, pieces.length);
    const start = now();
    const next: Sealed[] = [];
    for (const [index, piece] of pieces.entries()) {
      const iv = ivs[index];
      if (iv === undefined) throw new RangeError(`no nonce for segment ${String(index)}`);
      next.push({
        iv,
        ciphertext: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, piece),
      });
    }
    const elapsed = now() - start;
    sealed = next;
    return elapsed;
  };
  const decrypt = async (): Promise<{ elapsed: number; opened: ArrayBuffer[] }> => {
    const start = now();
    const opened: ArrayBuffer[] = [];
    for (const { iv, ciphertext } of sealed) {
      opened.push(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext));
    }
    return { elapsed: now() - start, opened };
  };

  environment.progress?.(`Encrypting (${mode})…`);
  const encryptTimes: number[] = [];
  for (let round = 0; round < settings.warmup + settings.runs; round++) {
    const elapsed = await encrypt();
    if (round >= settings.warmup) encryptTimes.push(elapsed);
  }

  environment.progress?.(`Decrypting (${mode})…`);
  const decryptTimes: number[] = [];
  let opened: ArrayBuffer[] = [];
  for (let round = 0; round < settings.warmup + settings.runs; round++) {
    const result = await decrypt();
    opened = result.opened;
    if (round >= settings.warmup) decryptTimes.push(result.elapsed);
  }

  // A benchmark of a cipher that changed the data would measure nothing useful.
  const intact =
    opened.length === pieces.length &&
    pieces.every((piece, index) => {
      const back = opened[index];
      return back !== undefined && sameBytes(piece, new Uint8Array(back));
    });
  if (!intact) throw new Error(`AES-GCM did not return the original data (${mode})`);

  const encryptTiming = summarize(encryptTimes);
  const decryptTiming = summarize(decryptTimes);
  return {
    mode,
    segments: pieces.length,
    encrypt: encryptTiming,
    decrypt: decryptTiming,
    encryptMiBPerSecond: mibPerSecond(settings.bytes, encryptTiming.medianMs),
    decryptMiBPerSecond: mibPerSecond(settings.bytes, decryptTiming.medianMs),
  };
}

export async function benchmarkAesGcm(
  settings: AesGcmSettings,
  environment: AesGcmEnvironment,
): Promise<AesGcmResults> {
  if (settings.runs < 1 || settings.bytes < 1 || settings.segmentBytes < 1) {
    throw new RangeError('runs, bytes and segmentBytes must be positive');
  }
  const { crypto } = environment;
  // Not extractable, as the app's keys will be.
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  const data = randomBytes(crypto, settings.bytes);
  const modes = [
    await measureMode('one call', [data], key, settings, environment),
    await measureMode('segments', split(data, settings.segmentBytes), key, settings, environment),
  ];
  return { algorithm: 'AES-256-GCM', ...settings, modes };
}

const milliseconds = (value: number): string => value.toFixed(3);
const throughput = (value: number | null): string => (value === null ? '–' : value.toFixed(0));

export function aesGcmTable(results: AesGcmResults): ResultTable {
  const size =
    results.bytes % (1024 * 1024) === 0
      ? `${String(results.bytes / (1024 * 1024))} MiB`
      : `${String(results.bytes / 1024)} KiB`;
  return {
    caption: `${results.algorithm} over ${size}, ${String(results.runs)} runs, times in ms`,
    head: ['Mode', 'Step', 'Median', 'p95', 'MiB/s'],
    rows: results.modes.flatMap((mode) => {
      const name =
        mode.mode === 'one call'
          ? 'One call'
          : `${String(mode.segments)} × ${String(results.segmentBytes / 1024)} KiB`;
      return [
        [
          name,
          'Encrypt',
          milliseconds(mode.encrypt.medianMs),
          milliseconds(mode.encrypt.p95Ms),
          throughput(mode.encryptMiBPerSecond),
        ],
        [
          name,
          'Decrypt',
          milliseconds(mode.decrypt.medianMs),
          milliseconds(mode.decrypt.p95Ms),
          throughput(mode.decryptMiBPerSecond),
        ],
      ];
    }),
  };
}
