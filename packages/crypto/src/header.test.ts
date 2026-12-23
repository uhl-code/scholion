import { expect, it } from 'vitest';
import { seal } from './envelope.ts';
import { plainHeader, readHeader } from './header.ts';
import { PLACE, projectKey } from './testing/files.ts';

it('ENC-01: a file that is not encrypted starts with six bytes and then its content', () => {
  expect(plainHeader()).toEqual(Uint8Array.of(0x53, 0x43, 0x48, 0x4c, 1, 0));
  expect(readHeader(plainHeader())).toEqual({ ok: true, value: { suite: 0, length: 6 } });
});

it('ENC-01: reads the header of an encrypted file without a key', async () => {
  const file = await seal(await projectKey(1, 0xffff_fffe), PLACE, new Uint8Array(3));
  expect(readHeader(file)).toEqual({
    ok: true,
    value: {
      suite: 1,
      epoch: 0xffff_fffe,
      salt: file.slice(10, 42),
      noncePrefix: file.slice(42, 49),
      committed: file.slice(0, 49),
      commitment: file.slice(49, 81),
    },
  });
});

it('ENC-01: reads a header that does not start at the beginning of its buffer', async () => {
  const file = await seal(await projectKey(1, 7), PLACE, new Uint8Array(3));
  const buffer = new Uint8Array(file.length + 5);
  buffer.set(file, 5);
  expect(readHeader(buffer.subarray(5))).toEqual(readHeader(file));
});

it('ENC-01: refuses unknown suites and format versions, and says which', () => {
  for (let value = 0; value < 256; value += 1) {
    const suite = plainHeader();
    suite[5] = value;
    if (value > 1) {
      expect(readHeader(suite)).toEqual({
        ok: false,
        error: { code: 'unsupported-suite', suite: value },
      });
    }
    const version = plainHeader();
    version[4] = value;
    if (value !== 1) {
      expect(readHeader(version)).toEqual({
        ok: false,
        error: { code: 'unsupported-version', version: value },
      });
    }
  }
});

it('ENC-01: refuses other files and a header that is cut off', async () => {
  const malformed = { ok: false, error: { code: 'malformed' } };
  for (let length = 0; length < 6; length += 1) {
    expect(readHeader(plainHeader().slice(0, length))).toEqual(malformed);
  }
  expect(readHeader(new TextEncoder().encode('SCHOLION'))).toEqual(malformed);
  const file = await seal(await projectKey(1), PLACE, new Uint8Array(0));
  for (let length = 6; length < 81; length += 1) {
    expect(readHeader(file.slice(0, length))).toEqual(malformed);
  }
});
