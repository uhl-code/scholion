import { describe, expect, it } from 'vitest';
import { checkNewPassphrase } from './passphrase.ts';

describe('a new passphrase', () => {
  it('ENC-02: is accepted in the form that counts for its strength', () => {
    expect(checkNewPassphrase(' Mu\u0308nchen\u00A0 an der  Isar ')).toEqual({
      ok: true,
      value: 'M\u00FCnchen an der Isar',
    });
    expect(checkNewPassphrase('密码 👩‍🔬 ❤️').ok).toBe(true);
  });

  it('ENC-02: loses the invisible characters of a pasted text', () => {
    expect(checkNewPassphrase('\uFEFFcor\u00ADrect\u200B horse\u200E')).toEqual({
      ok: true,
      value: 'correct horse',
    });
  });

  it.each(['', ' ', '\u00A0\u3000', '\u200B'])(
    'ENC-02: is refused when nothing is left of it: %j',
    (typed) => {
      expect(checkNewPassphrase(typed)).toEqual({ ok: false, error: { code: 'empty' } });
    },
  );

  it.each([
    ['a tab', 'two\twords'],
    ['a line break', 'two\nwords'],
    ['half of a surrogate pair', 'half \uD83D'],
    ['a line separator', 'two\u2028words'],
    ['a filler that shows nothing', 'Hangul \u3164'],
    ['a deprecated format character', 'old \u206A'],
    ['tag characters, which can hide a text', 'hidden \u{E0041}'],
    ['a mark too new for some system libraries', '\u0628\u0897\u0650'],
    ['two letters too new for some to be joined', '\u{105D2}\u0307'],
    ['a code point that Unicode never assigns', 'never \uFFFF'],
    ['a code point that Unicode has not assigned', 'not yet \u{E0FFF}'],
  ])('ENC-02: is refused with %s, which another device could read differently', (_, typed) => {
    expect(checkNewPassphrase(typed)).toEqual({
      ok: false,
      error: { code: 'unsupported-character' },
    });
  });
});
