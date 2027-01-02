import type { LoroDoc, LoroText } from 'loro-crdt';
import {
  type Brief,
  BRIEF_DEFAULTS,
  BRIEF_TEXTS,
  briefFields,
  type BriefText,
  type BriefValues,
} from '../schema/brief.ts';
import { failure, type Result, success } from '../result.ts';
import {
  type Changes,
  ensureText,
  isLockedText,
  type Reading,
  readFields,
  readTexts,
  writeFields,
} from './fields.ts';

/** What the work must achieve, whatever is written there. */
export function readBrief(doc: LoroDoc): Reading<Brief> {
  const map = doc.getMap('brief');
  const { value, unreadable } = readFields<BriefValues>(map, briefFields, BRIEF_DEFAULTS);
  const words = readTexts(map, BRIEF_TEXTS);
  return { value: { ...value, ...words.texts }, unreadable: [...unreadable, ...words.unreadable] };
}

/**
 * The question, thesis or scope, for writing. One that is missing is made (`ensureText`), so this
 * comes ahead of the author's change, in a commit that undo leaves out.
 */
export function briefText(
  doc: LoroDoc,
  field: BriefText,
): Result<LoroText, { readonly code: 'locked' }> {
  const map = doc.getMap('brief');
  return isLockedText(map, field) ? failure({ code: 'locked' }) : success(ensureText(map, field));
}

/** Writes what has changed, `null` for what the author takes back; the caller commits. */
export function writeBrief(doc: LoroDoc, changes: Changes<BriefValues>): void {
  writeFields<BriefValues>(doc.getMap('brief'), briefFields, BRIEF_DEFAULTS, changes);
}
