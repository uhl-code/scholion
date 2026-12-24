// Every engine brings two tables of Unicode, one for regular expressions and one for normalization,
// and they need not be of the same version. An engine that normalizes a passphrase differently
// from the others would lock its owner out.
import { expect, it } from 'vitest';
import { toHex, UNICODE_15_1 } from './testing/vectors.ts';
import { NOT_IN_UNICODE_15_1 } from './unicode-15-1.ts';

const codePoints = (text: string): string =>
  Array.from(text, (char) => char.codePointAt(0)?.toString(16)).join(' ');

async function digestOf(lines: readonly string[]): Promise<{ count: number; sha256: string }> {
  const bytes = new TextEncoder().encode(lines.join('\n'));
  const sha256 = toHex(await crypto.subtle.digest('SHA-256', bytes));
  return { count: lines.length, sha256 };
}

it('ENC-02: a new passphrase has only characters with the same normal form in every engine', async () => {
  const assigned: string[] = [];
  const normalized: string[] = [];
  for (let code = 0; code <= 0x10ffff; code += 1) {
    // Half of a surrogate pair is no character.
    if (code >= 0xd800 && code <= 0xdfff) continue;
    const char = String.fromCodePoint(code);
    if (NOT_IN_UNICODE_15_1.test(char)) continue;
    assigned.push(codePoints(char));
    const forms = [char, char.normalize('NFC'), char.normalize('NFD')];
    // Next to a mark of the lowest and of the highest class, every other mark changes places.
    const moves = [`x${char}\u0334`, `x\u0345${char}`].some((text) => text.normalize() !== text);
    if (moves || forms.some((form) => form !== char)) {
      normalized.push(forms.map(codePoints).join('='));
    }
  }
  expect(await digestOf(assigned)).toEqual(UNICODE_15_1.assigned);
  expect(await digestOf(normalized)).toEqual(UNICODE_15_1.normalized);
}, 30_000);
