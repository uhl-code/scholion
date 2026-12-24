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
 * Soft hyphen, zero-width space, joiners, word joiner, byte order mark, the marks and controls for
 * the direction of text, and variation selectors. Pasted text brings them along, and keyboards
 * differ in whether they send them: a heart may come with or without the selector for its look.
 */
const INVISIBLE =
  // eslint-disable-next-line no-misleading-character-class -- escaped, because each is meant alone
  /[\u00AD\u061C\u180B-\u180D\u180F\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFE00-\uFE0F\uFEFF\u{E0100}-\u{E01EF}]/gu;

/**
 * Control characters, line separators, halves of surrogate pairs and the other characters that
 * show nothing, such as the Hangul filler.
 */
const NOT_VISIBLE_TEXT = /[\p{Cc}\p{Zl}\p{Zp}\p{Cs}\p{DI}]/u;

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
  if ([NOT_VISIBLE_TEXT, NOT_IN_UNICODE_15_1].some((refused) => refused.test(normalized))) {
    return failure({ code: 'unsupported-character' });
  }
  return normalized === '' ? failure({ code: 'empty' }) : success(normalized);
}

export function passphraseBytes(typed: string): Bytes {
  return new TextEncoder().encode(normalizePassphrase(typed));
}
