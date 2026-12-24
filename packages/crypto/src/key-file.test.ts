import { describe, expect, it } from 'vitest';
import { utf8 } from './bytes.ts';
import { type KeyFile, readKeyFile, writeKeyFile } from './key-file.ts';
import type { Bytes } from './result.ts';
import { KEY_FILES } from './testing/vectors.ts';

const [VECTOR] = KEY_FILES;
if (VECTOR === undefined) throw new Error('No vector.');
const KEYS = VECTOR.keyFile.content;
const MALFORMED = { ok: false, error: { code: 'malformed' } };

function written(keyFile: KeyFile): Bytes {
  const file = writeKeyFile(keyFile);
  if (!file.ok) throw new Error(file.error.code);
  return file.value;
}

const read = (content: unknown): ReturnType<typeof readKeyFile> =>
  readKeyFile(utf8(JSON.stringify(content)));

const without = (member: string, from: object = KEYS): object =>
  Object.fromEntries(Object.entries(from).filter(([name]) => name !== member));

describe('a key file', () => {
  it('ENC-01: is written as JSON and read again', () => {
    const file = written(KEYS);
    expect(new TextDecoder().decode(file)).toBe(`${JSON.stringify(KEYS)}\n`);
    expect(readKeyFile(file)).toEqual({ ok: true, value: KEYS });
  });

  it('ENC-01: is read with the byte order mark that some editors add', () => {
    expect(readKeyFile(utf8(`\uFEFF${JSON.stringify(KEYS)}`))).toEqual({
      ok: true,
      value: KEYS,
    });
  });

  it('ENC-08: keeps what a newer version of the app has added', () => {
    const newer = {
      ...KEYS,
      passkeys: [{ credentialId: 'x' }],
      passphrase: { ...KEYS.passphrase, note: 1 },
    };
    const keys = read(newer);
    if (!keys.ok) throw new Error(keys.error.code);
    expect(JSON.parse(new TextDecoder().decode(written(keys.value)))).toEqual(newer);
  });

  it.each([2, 999])('ENC-01: names the format version %i that it does not know', (version) => {
    // A newer file may lack what this version requires.
    expect(read({ format: 'scholion-keys', formatVersion: version })).toEqual({
      ok: false,
      error: { code: 'unsupported-version', version },
    });
  });

  it.each<[string, unknown]>([
    ['nothing', null],
    ['a list', [KEYS]],
    ['another format', { ...KEYS, format: 'scholion-vault' }],
    ['no version', without('formatVersion')],
    ['version 0', { ...KEYS, formatVersion: 0 }],
    ['a version as text', { ...KEYS, formatVersion: '1' }],
    ['no epoch', without('epoch')],
    ['a negative epoch', { ...KEYS, epoch: -1 }],
    ['half an epoch', { ...KEYS, epoch: 0.5 }],
    ['an epoch beyond 32 bits', { ...KEYS, epoch: 2 ** 32 }],
    ['no passphrase', without('passphrase')],
    ['no recovery key', without('recoveryKey')],
    ['no salt', { ...KEYS, passphrase: without('salt', KEYS.passphrase) }],
    ['a short salt', { ...KEYS, passphrase: { ...KEYS.passphrase, salt: '00'.repeat(15) } }],
    ['a salt that is no text', { ...KEYS, passphrase: { ...KEYS.passphrase, salt: [0] } }],
    ['passes beyond 32 bits', { ...KEYS, passphrase: { ...KEYS.passphrase, passes: 2 ** 32 + 3 } }],
    ['half a pass', { ...KEYS, passphrase: { ...KEYS.passphrase, passes: 3.5 } }],
    ['no revision', { ...KEYS, recoveryKey: without('revision', KEYS.recoveryKey) }],
    ['revision 0', { ...KEYS, recoveryKey: { ...KEYS.recoveryKey, revision: 0 } }],
    ['no mac', without('mac')],
    ['a short mac', { ...KEYS, mac: '00'.repeat(31) }],
    ['passes as text', { ...KEYS, passphrase: { ...KEYS.passphrase, passes: '3' } }],
    ['a long nonce', { ...KEYS, recoveryKey: { ...KEYS.recoveryKey, nonce: '00'.repeat(13) } }],
    ['upper case', { ...KEYS, recoveryKey: { ...KEYS.recoveryKey, nonce: 'AB'.repeat(12) } }],
    [
      'a wrapped key without its tag',
      { ...KEYS, recoveryKey: { ...KEYS.recoveryKey, wrappedKey: '00'.repeat(32) } },
    ],
    [
      'a line break behind the nonce',
      { ...KEYS, recoveryKey: { ...KEYS.recoveryKey, nonce: `${'00'.repeat(12)}\n` } },
    ],
  ])('ENC-01: is refused with %s', (_, content) => {
    expect(read(content)).toEqual(MALFORMED);
  });

  it.each([
    ['no bytes', new Uint8Array(0)],
    ['half a file', written(KEYS).slice(0, 200)],
    ['bytes that are not UTF-8', Uint8Array.of(0x22, 0xff, 0x22)],
  ])('ENC-01: is refused as a file of %s', (_, file) => {
    expect(readKeyFile(file)).toEqual(MALFORMED);
  });

  it('ENC-01: is refused beyond 64 KiB, and never written that large', () => {
    const sized = (length: number): KeyFile => {
      const empty = JSON.stringify({ ...KEYS, note: '' }).length;
      return { ...KEYS, note: 'x'.repeat(length - empty) };
    };
    expect(read(sized(65_536)).ok).toBe(true);
    expect(read(sized(65_537))).toEqual(MALFORMED);
    expect(readKeyFile(written(sized(65_535))).ok).toBe(true);
    expect(writeKeyFile(sized(65_536))).toEqual({ ok: false, error: { code: 'too-large' } });
  });

  it('ENC-01: is refused with more than 32 levels, which not every browser could write again', () => {
    const nested = (levels: number): Bytes => {
      const inner = '['.repeat(levels - 1) + ']'.repeat(levels - 1);
      return utf8(JSON.stringify(KEYS).replace('{', `{"note":${inner},`));
    };
    expect(readKeyFile(nested(32)).ok).toBe(true);
    for (const levels of [33, 30_000]) expect(readKeyFile(nested(levels))).toEqual(MALFORMED);
    // Another version may have more, and what a later member of the same name replaces is gone.
    const text = new TextDecoder().decode(nested(33));
    const newer = utf8(text.replace('"formatVersion":1', '"formatVersion":2'));
    expect(readKeyFile(newer)).toEqual({
      ok: false,
      error: { code: 'unsupported-version', version: 2 },
    });
    expect(readKeyFile(utf8(text.replace(/\}$/u, ',"note":0}'))).ok).toBe(true);
  });

  it('ENC-01: is read with whole numbers however they are written', () => {
    const text = JSON.stringify(KEYS).replace('"formatVersion":1', '"formatVersion":1.0');
    const passes = `"passes":${String(KEYS.passphrase.passes)}`;
    expect(text).toContain(passes);
    const keys = readKeyFile(utf8(text.replace(passes, '"passes":0.5e1')));
    expect(keys).toMatchObject({
      ok: true,
      value: { formatVersion: 1, passphrase: { passes: 5 } },
    });
  });

  it('ENC-01: cannot change what other objects inherit', () => {
    const text = JSON.stringify(KEYS).replace('{', '{"__proto__":{"polluted":true},');
    const keys = readKeyFile(utf8(text));
    expect(keys.ok).toBe(true);
    const value: Partial<KeyFile> = keys.ok ? keys.value : {};
    expect(value['polluted']).toBeUndefined();
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });
});
