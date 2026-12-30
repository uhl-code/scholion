import { expect, it } from 'vitest';
import { toHex, utf8 } from './bytes.ts';
import { sha256 } from './sha256.ts';

// The example of FIPS 180-4 that NIST publishes for one block, and the empty message.
it.each([
  ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
  ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
])('ENC-01: SHA-256 of "%s"', async (text, expected) => {
  expect(toHex(await sha256(utf8(text)))).toBe(expected);
});
