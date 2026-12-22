// The expected tags of the Argon2id page, checked with Node's crypto (OpenSSL), an implementation
// that is none of those under comparison.
import { argon2Sync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { RFC_9106, SMALL_VECTORS, UNLOCK } from '../src/argon2id/vectors.ts';

describe('the known answers of the Argon2id page', () => {
  it.each([RFC_9106, ...SMALL_VECTORS, UNLOCK])(
    'M00-09a OpenSSL computes the tag of "$name"',
    ({ input, tag }) => {
      const computed = argon2Sync('argon2id', {
        message: input.password,
        nonce: input.salt,
        memory: input.memoryKiB,
        passes: input.passes,
        parallelism: input.lanes,
        tagLength: input.tagLength,
        ...(input.secret === undefined ? {} : { secret: input.secret }),
        ...(input.associatedData === undefined ? {} : { associatedData: input.associatedData }),
      });
      expect(computed.toString('hex')).toBe(tag);
    },
  );

  it('M00-09a an unlock is measured with the minimum parameters of encryption.md', () => {
    const { memoryKiB, passes, lanes } = UNLOCK.input;
    expect([memoryKiB, passes, lanes]).toEqual([64 * 1024, 3, 1]);
  });
});
