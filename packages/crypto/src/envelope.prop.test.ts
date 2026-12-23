import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type FileKind, type FilePlace, freshRandomness, open, seal } from './envelope.ts';
import { paddedLength } from './padding.ts';
import { importProjectKey } from './project-key.ts';
import type { Bytes } from './result.ts';
import {
  contentOfLength,
  HEADER_BYTES,
  type Parts,
  PLACE,
  projectKey,
  putTogether,
  sameBytes,
  SEGMENT_BYTES,
  segmentAt,
  takeApart,
  withBitFlipped,
} from './testing/files.ts';

const key = await projectKey(1);
/** Grows with `FC_NUM_RUNS`; a run takes about 5 ms, more while other packages are tested too. */
const TIMEOUT_MS = 5_000 + (fc.readConfigureGlobal().numRuns ?? 100) * 50;

const portableText = fc.stringMatching(/^[\w./-]{1,60}$/u);
const place: fc.Arbitrary<FilePlace> = fc.record({
  projectId: portableText,
  kind: fc.constantFrom<FileKind[]>(
    'update',
    'snapshot',
    'attachment',
    'change-set',
    'mirror-map',
    'search-index',
  ),
  name: portableText,
});
/** Content lengths around the places where a plaintext of 8 bytes more begins a new segment. */
const boundaryLength = fc
  .tuple(fc.integer({ min: 1, max: 4 }), fc.integer({ min: -2_100, max: 2_100 }))
  .map(([segments, offset]) => segments * SEGMENT_BYTES - 8 + offset);
const contentLength = fc.oneof(fc.nat({ max: 300 }), fc.nat({ max: 300_000 }), boundaryLength);

const fileOf = (segments: number): Promise<Bytes> =>
  seal(key, PLACE, contentOfLength((segments - 1) * SEGMENT_BYTES + 1_000));

interface Attack {
  readonly parts: Parts;
  /** Two different segments of the file. */
  readonly at: number;
  readonly other: number;
  readonly amount: number;
  readonly earlier: Parts;
}

/** What someone who can write to the folder, but has no key, can do to the segments of a file. */
const MANIPULATIONS: readonly (readonly [string, (attack: Attack) => Bytes[]])[] = [
  [
    'change one bit',
    ({ parts, at, amount }) => {
      const segment = segmentAt(parts, at);
      return parts.segments.with(at, withBitFlipped(segment, amount % (segment.length * 8)));
    },
  ],
  [
    'swap two',
    ({ parts, at, other }) =>
      parts.segments.with(at, segmentAt(parts, other)).with(other, segmentAt(parts, at)),
  ],
  ['leave one out', ({ parts, at }) => parts.segments.toSpliced(at, 1)],
  [
    'cut the end off',
    ({ parts, amount }) => {
      const last = parts.segments.length - 1;
      return parts.segments.with(last, segmentAt(parts, last).slice(0, -1 - (amount % 1_000)));
    },
  ],
  [
    'repeat one somewhere',
    ({ parts, at, other }) => parts.segments.toSpliced(other, 0, segmentAt(parts, at)),
  ],
  ['repeat one at the end', ({ parts, at }) => [...parts.segments, segmentAt(parts, at)]],
  [
    'put back the one of an earlier file',
    ({ parts, at, earlier }) => parts.segments.with(at, segmentAt(earlier, at)),
  ],
];

function codeForHeaderByte(byte: number, bit: number): string {
  if (byte < 4) return 'malformed';
  if (byte === 4) return 'unsupported-version';
  if (byte === 5) return bit % 8 === 0 ? 'not-encrypted' : 'unsupported-suite';
  return byte < 10 ? 'other-key-epoch' : 'wrong-key';
}

async function expectRefused(file: Bytes, code: string): Promise<void> {
  expect(await open(key, PLACE, file)).toEqual({ ok: false, error: { code } });
}

describe('the envelope of suite 1', () => {
  it('ENC-01: round trip at every segment boundary', { timeout: TIMEOUT_MS }, async () => {
    await fc.assert(
      fc.property(place, contentLength, fc.nat(), async (where, length, seed) => {
        const content = contentOfLength(length, seed);
        const file = await seal(key, where, content);
        const plaintext = paddedLength(8 + length);
        const segments = Math.ceil(plaintext / SEGMENT_BYTES);
        expect(file).toHaveLength(HEADER_BYTES + plaintext + segments * 16);
        const opened = await open(key, where, file);
        expect(opened.ok && sameBytes(opened.value, content)).toBe(true);
      }),
    );
    // 16 segments are encrypted at a time, so 16 and 32 also end a batch.
    for (const segments of [1, 2, 3, 15, 16, 17, 32]) {
      for (const offset of [-1, 0, 1]) {
        const content = contentOfLength(segments * SEGMENT_BYTES - 8 + offset);
        const opened = await open(key, PLACE, await seal(key, PLACE, content));
        expect(opened.ok && sameBytes(opened.value, content)).toBe(true);
      }
    }
  });

  it(
    'ENC-01: rejects changed, swapped, truncated, reordered, duplicated or replayed segments',
    { timeout: TIMEOUT_MS },
    async () => {
      // Two segments are the fewest that can be swapped.
      const files: { readonly count: number; readonly parts: Parts; readonly earlier: Parts }[] =
        [];
      for (const count of [2, 3, 4]) {
        // Both written with the same key, content and place.
        const [parts, earlier] = [takeApart(await fileOf(count)), takeApart(await fileOf(count))];
        expect(parts.segments).toHaveLength(count);
        files.push({ count, parts, earlier });
      }
      await fc.assert(
        fc.property(
          fc.constantFrom(...MANIPULATIONS),
          fc.constantFrom(...files),
          fc.nat(),
          fc.nat(),
          fc.nat(),
          async ([, manipulate], { count, parts, earlier }, first, second, amount) => {
            const at = first % count;
            const other = (at + 1 + (second % (count - 1))) % count;
            const segments = manipulate({ parts, at, other, amount, earlier });
            await expectRefused(putTogether({ header: parts.header, segments }), 'damaged');
          },
        ),
      );
    },
  );

  it('ENC-01: rejects manipulated segments behind the first batch of 16', async () => {
    const [parts, earlier] = [takeApart(await fileOf(18)), takeApart(await fileOf(18))];
    for (const [name, manipulate] of MANIPULATIONS) {
      for (const [at, other] of [
        [15, 16],
        [16, 0],
        [17, 1],
      ] as const) {
        const segments = manipulate({ parts, at, other, amount: 4_711, earlier });
        const opened = await open(key, PLACE, putTogether({ header: parts.header, segments }));
        expect(opened, `${name}, ${String(at)}`).toEqual({ ok: false, error: { code: 'damaged' } });
      }
    }
  });

  it('ENC-01: rejects the header of another file with the same key, content and place', async () => {
    const [one, other] = [takeApart(await fileOf(2)), takeApart(await fileOf(2))];
    await expectRefused(putTogether({ ...one, header: other.header }), 'damaged');
  });

  it('ENC-01: rejects a header in which any bit was changed', async () => {
    const file = await seal(key, PLACE, contentOfLength(10));
    for (let bit = 0; bit < HEADER_BYTES * 8; bit += 1) {
      const opened = await open(key, PLACE, withBitFlipped(file, bit));
      const error = { code: codeForHeaderByte(bit >> 3, bit) };
      expect(opened, `bit ${String(bit)}`).toMatchObject({ ok: false, error });
    }
  });

  it('ENC-01: rejects a wrong key', { timeout: TIMEOUT_MS }, async () => {
    await fc.assert(
      fc.property(
        fc.uint8Array({ minLength: 32, maxLength: 32 }),
        contentLength,
        async (raw, length) => {
          fc.pre(raw.some((byte) => byte !== 1));
          const wrong = await importProjectKey(raw, 0);
          const file = await seal(wrong, PLACE, contentOfLength(length));
          await expectRefused(file, 'wrong-key');
        },
      ),
    );
  });

  it(
    'ENC-01: gives any other bytes an error of their own, never an exception',
    { timeout: TIMEOUT_MS },
    async () => {
      const start = Uint8Array.of(0x53, 0x43, 0x48, 0x4c, 1, 1, 0, 0, 0, 0);
      await fc.assert(
        fc.property(fc.boolean(), fc.uint8Array({ maxLength: 200 }), async (known, bytes) => {
          const file = known ? Uint8Array.of(...start, ...bytes) : Uint8Array.from(bytes);
          expect((await open(key, PLACE, file)).ok).toBe(false);
        }),
      );
    },
  );

  it('ENC-01: salts never repeat across a million files', { timeout: 60_000 }, () => {
    // Salts that differ in their first eight bytes differ, and each gives a file key of its own.
    const starts = new BigUint64Array(1_000_000);
    for (let file = 0; file < starts.length; file += 1) {
      starts[file] = new DataView(freshRandomness().salt.buffer).getBigUint64(0);
    }
    starts.sort();
    expect(starts.findIndex((start, index) => index > 0 && start === starts[index - 1])).toBe(-1);
  });
});
