import { describe, expect, it, vi } from 'vitest';
import { parseRecoveryKey, recoveryKeyText } from './recovery-key.ts';
import { hex, KEY_FILES } from './testing/vectors.ts';

const MISTYPED = { ok: false, error: { code: 'mistyped-recovery-key' } };
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Bytes with every character of the alphabet in their text. */
const RAW = hex('00443214c74254b635cf84653a56d7c675be77df08043214c74254b635cf8465');
const TEXT = await recoveryKeyText(RAW);
const CHARS = Array.from(TEXT.replaceAll('-', ''));

const swapped = (index: number): string => {
  const [one = '', other = ''] = CHARS.slice(index, index + 2);
  return CHARS.toSpliced(index, 2, other, one).join('');
};

describe('a recovery key', () => {
  it('ENC-02: is shown as 14 groups of four characters that are hard to confuse', () => {
    expect(TEXT).toMatch(/^(?:[0-9A-HJKMNP-TV-Z]{4}-){13}[0-9A-HJKMNP-TV-Z]{4}$/u);
    expect(new Set(CHARS).size).toBe(32);
  });

  it.each([
    ['lower case', TEXT.toLowerCase()],
    ['no hyphens', TEXT.replaceAll('-', '')],
    ['spaces instead of hyphens', TEXT.replaceAll('-', ' ')],
    [
      'line breaks and spaces around it, as copied from a file',
      ` \r\n${TEXT.replace('-', '-\n')}\t\n`,
    ],
    ['dashes that a word processor puts in', TEXT.replaceAll('-', '\u2013')],
    ['a rare line break (U+0085)', TEXT.replaceAll('-', '\u0085')],
    ['invisible characters', `\uFEFF${TEXT.replaceAll('-', '-\u200B')}\u200E`],
    [
      'full-width characters',
      TEXT.replace(/[!-~]/gu, (char) => String.fromCodePoint(char.charCodeAt(0) + 0xfee0)),
    ],
    ['the letters i and l for the digit 1', TEXT.replace('1', 'i').replace('1', 'L')],
    ['the letter o for the digit 0', TEXT.replaceAll('0', 'o')],
  ])('ENC-02: is read with %s', async (_, typed) => {
    expect(await parseRecoveryKey(typed)).toEqual({ ok: true, value: RAW });
  });

  it('ENC-02: is recognised as mistyped with any one character wrong', async () => {
    for (const [index, right] of CHARS.entries()) {
      for (const wrong of ALPHABET.replace(right, '')) {
        const typed = CHARS.with(index, wrong).join('');
        expect(await parseRecoveryKey(typed), typed).toEqual(MISTYPED);
      }
    }
  });

  it('ENC-02: is recognised as mistyped with two neighbours swapped', async () => {
    for (let index = 0; index + 1 < CHARS.length; index += 1) {
      if (CHARS[index] === CHARS[index + 1]) continue;
      expect(await parseRecoveryKey(swapped(index)), String(index)).toEqual(MISTYPED);
    }
  });

  it.each([
    ['nothing', ''],
    ['a character missing', TEXT.slice(0, -1)],
    ['a character too many', `${TEXT}0`],
    ['a group missing', TEXT.slice(5)],
    ['the letter u, which it never has', TEXT.replace('Z', 'U')],
    ['an umlaut', TEXT.replace('A', 'Ä')],
    ['a passphrase', 'correct horse battery staple'],
  ])('ENC-02: is recognised as mistyped with %s', async (_, typed) => {
    expect(await parseRecoveryKey(typed)).toEqual(MISTYPED);
  });

  it.each(KEY_FILES)('ENC-02: has the text of the fixed vector: $comment', async (vector) => {
    expect(await recoveryKeyText(hex(vector.recoveryKey))).toBe(vector.recoveryKeyText);
    expect(await parseRecoveryKey(vector.recoveryKeyText)).toEqual({
      ok: true,
      value: hex(vector.recoveryKey),
    });
  });

  it('ENC-01: leaves no bytes behind when it was mistyped, and one copy when it was not', async () => {
    const digest = vi.spyOn(crypto.subtle, 'digest');
    const parsed = await parseRecoveryKey(TEXT);
    await parseRecoveryKey(swapped(0));
    const buffers = digest.mock.calls.map(
      ([, data]) => new Uint8Array((data as Uint8Array).buffer as ArrayBuffer),
    );
    digest.mockRestore();
    if (!parsed.ok) throw new Error(parsed.error.code);
    parsed.value.fill(0);
    expect(buffers).toEqual([new Uint8Array(35), new Uint8Array(35)]);
  });

  it('ENC-02: refuses to show anything but 32 bytes', async () => {
    await expect(recoveryKeyText(new Uint8Array(31))).rejects.toThrow(RangeError);
  });
});
