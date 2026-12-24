import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { type Binding, newer, reveal, unwrap, wrap, type WrappedKey } from './key-file.ts';
import { parseRecoveryKey, recoveryKeyText } from './recovery-key.ts';
import type { Bytes } from './result.ts';
import { withBitFlipped } from './testing/files.ts';
import { hex, toHex } from './testing/vectors.ts';

const bytes = (length: number): fc.Arbitrary<Bytes> =>
  fc.uint8Array({ minLength: length, maxLength: length }).map((array) => Uint8Array.from(array));

/** Grows with `FC_NUM_RUNS`; a run takes about 1 ms, more while other packages are tested too. */
const TIMEOUT_MS = 5_000 + (fc.readConfigureGlobal().numRuns ?? 100) * 20;

const uint32 = fc.nat({ max: 0xffff_ffff });
const binding: fc.Arbitrary<Binding> = fc.record({
  projectId: fc.stringMatching(/^prj-[0-9a-z]{1,8}$/u),
  epoch: uint32,
  revision: uint32,
  argon2id: fc.option(
    fc.record({ memoryKiB: uint32, passes: uint32, lanes: uint32, salt: bytes(16) }),
    { nil: undefined },
  ),
});

const wrappingKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
  'encrypt',
  'decrypt',
  'unwrapKey',
]);

const same = (one: Binding, other: Binding): boolean => {
  const text = ({ projectId, epoch, revision, argon2id }: Binding): string =>
    JSON.stringify([projectId, epoch, revision, argon2id]);
  return text(one) === text(other);
};

it(
  'ENC-01: a wrapped key opens with the key and for the place it was wrapped for',
  { timeout: TIMEOUT_MS },
  async () => {
    await fc.assert(
      fc.property(binding, bytes(32), async (place, raw) => {
        const wrapped = await wrap(wrappingKey, place, raw);
        expect(await reveal(wrappingKey, place, wrapped)).toEqual(raw);
        expect((await unwrap(wrappingKey, place, wrapped))?.epoch).toBe(place.epoch);
      }),
    );
  },
);

it('ENC-01: a wrapped key opens nowhere else', { timeout: TIMEOUT_MS }, async () => {
  await fc.assert(
    fc.property(binding, binding, bytes(32), async (place, other, raw) => {
      fc.pre(!same(place, other));
      const wrapped = await wrap(wrappingKey, place, raw);
      expect(await unwrap(wrappingKey, other, wrapped)).toBeUndefined();
      // One field at a time, the hardest to notice.
      for (const changed of [
        { ...place, projectId: other.projectId },
        { ...place, epoch: other.epoch },
        { ...place, revision: other.revision },
        { ...place, argon2id: other.argon2id },
      ]) {
        if (same(changed, place)) continue;
        expect(await unwrap(wrappingKey, changed, wrapped)).toBeUndefined();
      }
    }),
  );
});

it(
  'ENC-01: a wrapped key with any changed bit opens nothing',
  { timeout: TIMEOUT_MS },
  async () => {
    await fc.assert(
      fc.property(binding, bytes(32), fc.nat({ max: 60 * 8 - 1 }), async (place, raw, bit) => {
        const { nonce, wrappedKey } = await wrap(wrappingKey, place, raw);
        const changed = toHex(withBitFlipped(hex(nonce + wrappedKey), bit));
        const wrapped = { nonce: changed.slice(0, 24), wrappedKey: changed.slice(24) };
        expect(await unwrap(wrappingKey, place, wrapped)).toBeUndefined();
        expect(await reveal(wrappingKey, place, wrapped)).toBeUndefined();
      }),
    );
  },
);

it(
  'ENC-02: a recovery key is read again, however it is typed',
  { timeout: TIMEOUT_MS },
  async () => {
    const separator = fc.constantFrom('', '-', ' ', '\n', '\u2013', '\u00A0', ' - ', '\u200B');
    const lookAlikes: Readonly<Record<string, readonly string[]>> = {
      0: ['0', 'o', 'O'],
      1: ['1', 'i', 'I', 'l', 'L'],
    };
    const confused = (char: string, other: number): string => {
      const choices = lookAlikes[char] ?? [char];
      return choices[other % choices.length] ?? char;
    };
    await fc.assert(
      fc.property(
        bytes(32),
        fc.array(fc.record({ separator, lower: fc.boolean(), other: fc.nat() }), {
          minLength: 56,
          maxLength: 56,
        }),
        async (raw, styles) => {
          const chars = Array.from((await recoveryKeyText(raw)).replaceAll('-', ''));
          const typed = styles.map((style, index) => {
            const char = confused(chars[index] ?? '', style.other);
            return style.separator + (style.lower ? char.toLowerCase() : char);
          });
          expect(await parseRecoveryKey(typed.join(''))).toEqual({ ok: true, value: raw });
        },
      ),
    );
  },
);

it('ENC-08: devices that merge the same entries in any order agree on the one that counts', async () => {
  const entry: fc.Arbitrary<WrappedKey> = fc.record({
    revision: fc.integer({ min: 1, max: 3 }),
    nonce: fc.constant(''),
    wrappedKey: fc.constantFrom('00', '01', '02'),
  });
  await fc.assert(
    fc.property(entry, entry, entry, (one, two, three) => {
      expect(newer(one, two)).toEqual(newer(two, one));
      expect(newer(newer(one, two), three)).toEqual(newer(one, newer(two, three)));
      expect(newer(one, one)).toBe(one);
      expect(newer(one, two).revision).toBe(Math.max(one.revision, two.revision));
    }),
  );
});
