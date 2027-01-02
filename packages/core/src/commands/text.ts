// Changes of a text, letter by letter or all at once, so that Loro merges them with what another
// device types in the same text. Whoever shows the text says what it shows at that place: a change
// that was made for other words is refused.
import type { LoroText } from 'loro-crdt';
import { z } from 'zod';
import { failure, type Result, success } from '../result.ts';
import type { Typed } from './typing.ts';

// Zod would otherwise try `new Function`, which the CSP of the app refuses (ADR-0012).
z.config({ jitless: true });

/** Loro keeps no half of a character. */
export const words = z.string().refine((text) => text.isWellFormed());

export const textEdit = z.strictObject({
  /** Counted as JavaScript counts: a character outside the BMP is two. */
  at: z.int().nonnegative(),
  remove: words,
  insert: words,
});
export type TextEdit = z.infer<typeof textEdit>;

/** The text is not what the author saw; the view shows it anew, and the author changes it again. */
export interface Outdated {
  readonly code: 'outdated';
}

/** In place of the text there is something that a newer version may understand. */
export interface Locked {
  readonly code: 'locked';
}

/** Whether the text says what the author saw there. */
export const checkEdit = (now: string, { at, remove }: TextEdit): Result<null, Outdated> =>
  !now.startsWith(remove, at) || at > now.length || splitsCharacter(now, at)
    ? failure({ code: 'outdated' })
    : success(null);

/** Whether anything was written. */
export function editText(text: LoroText, edit: TextEdit): Result<boolean, Outdated> {
  const checked = checkEdit(text.toString(), edit);
  if (!checked.ok) return checked;
  const { at, remove, insert } = edit;
  if (remove === insert) return success(false);
  if (remove !== '') text.delete(at, remove.length);
  if (insert !== '') text.insert(at, insert);
  return success(true);
}

const splitsCharacter = (text: string, at: number): boolean =>
  /^[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(text.slice(Math.max(at - 1, 0), at + 1)) && at > 0;

export const typedIn = (text: LoroText, { at, remove, insert }: TextEdit): Typed => ({
  text: text.id,
  at,
  removed: remove.length,
  inserted: insert.length,
  // Some input methods and dictation put the blank in front of the word.
  startsWord:
    remove === '' &&
    (/^\s+\S/u.test(insert) || (/^\S/u.test(insert) && !/\S$/u.test(text.toString().slice(0, at)))),
});
