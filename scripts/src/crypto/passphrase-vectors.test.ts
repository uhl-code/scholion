// The fixed Argon2id vectors of packages/crypto, checked with Node's crypto (OpenSSL): hash-wasm
// takes no associated data, so it cannot compute the test vector of RFC 9106 itself (ADR-0012).
import { argon2Sync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { REPO_ROOT } from '../workspace.ts';

const vector = z.object({
  comment: z.string(),
  utf8: z.string(),
  salt: z.string(),
  memoryKiB: z.number(),
  passes: z.number(),
  lanes: z.number(),
  key: z.string(),
});
const { argon2id } = z
  .object({ argon2id: z.array(vector) })
  .parse(JSON.parse(readFileSync(path.join(REPO_ROOT, 'fixtures/crypto/passphrase.json'), 'utf8')));

it('M00-09c OpenSSL computes the Argon2id vector of RFC 9106, section 5.3', () => {
  const tag = argon2Sync('argon2id', {
    message: Buffer.alloc(32, 1),
    nonce: Buffer.alloc(16, 2),
    secret: Buffer.alloc(8, 3),
    associatedData: Buffer.alloc(12, 4),
    memory: 32,
    passes: 3,
    parallelism: 4,
    tagLength: 32,
  });
  expect(tag.toString('hex')).toBe(
    '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659',
  );
});

it.each(argon2id)(
  'M00-09c OpenSSL computes the fixed vector: $comment',
  (input) => {
    const key = argon2Sync('argon2id', {
      message: Buffer.from(input.utf8, 'hex'),
      nonce: Buffer.from(input.salt, 'hex'),
      memory: input.memoryKiB,
      passes: input.passes,
      parallelism: input.lanes,
      tagLength: 32,
    });
    expect(key.toString('hex')).toBe(input.key);
  },
  30_000,
);
