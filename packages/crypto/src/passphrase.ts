// One form for the same passphrase, however a keyboard or system writes it
// (docs/tech/encryption.md#from-the-typed-passphrase-to-bytes).
import { type Bytes, failure, type Result, success } from './result.ts';
import { NOT_IN_UNICODE_15_1 } from './unicode-15-1.ts';

export type NewPassphraseError =
  /** Nothing but spaces and invisible characters. */
  | { readonly code: 'empty' }
  /** Has a character that shows nothing or that another device could read differently. */
  | { readonly code: 'unsupported-character' };

/**
 * Soft hyphen, zero-width space, word joiner, byte order mark and the marks and controls for the
 * direction of text. They come along with pasted text, and nobody sees them.
 */
const INVISIBLE = /[\u00AD\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu;

/** Control characters, line separators and halves of surrogate pairs. */
const NOT_TEXT = /[\p{Cc}\p{Zl}\p{Zp}\p{Cs}]/u;
/**
 * The other characters that show nothing, such as the Hangul filler. Joiners and variation
 * selectors stay, because scripts and emoji need them.
 */
// eslint-disable-next-line no-misleading-character-class -- escaped, because each is meant alone
const UNSEEN = /(?![\u200C\u200D\u180B-\u180F\uFE00-\uFE0F\u{E0100}-\u{E01EF}])\p{DI}/u;

/** The text whose bytes are stretched, for a new passphrase and for an entered one alike. */
export function normalizePassphrase(typed: string): string {
  return typed
    .replace(INVISIBLE, '')
    .replace(/\p{Zs}/gu, ' ')
    .normalize('NFC')
    .replace(/ {2,}/gu, ' ')
    .replace(/^ | $/gu, '');
}

/**
 * Whether a passphrase can be set, and its normalized text, which is what a strength estimate has
 * to look at. An entered passphrase needs no check: a wrong one opens nothing.
 */
export function checkNewPassphrase(typed: string): Result<string, NewPassphraseError> {
  const normalized = normalizePassphrase(typed);
  if ([NOT_TEXT, UNSEEN, NOT_IN_UNICODE_15_1].some((refused) => refused.test(normalized))) {
    return failure({ code: 'unsupported-character' });
  }
  return normalized === '' ? failure({ code: 'empty' }) : success(normalized);
}

export function passphraseBytes(typed: string): Bytes {
  return new TextEncoder().encode(normalizePassphrase(typed));
}
