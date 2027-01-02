import type { LoroDoc, LoroText } from 'loro-crdt';
import {
  type Brief,
  BRIEF_DEFAULTS,
  BRIEF_TEXTS,
  briefFields,
  type BriefText,
  type BriefValues,
} from '../schema/brief.ts';
import { ensureText, type Reading, readFields, textAt, writeFields } from './fields.ts';

/** What the work must achieve, whatever is written there. */
export function readBrief(doc: LoroDoc): Reading<Brief> {
  const map = doc.getMap('brief');
  const { value, unreadable } = readFields<BriefValues>(map, briefFields, BRIEF_DEFAULTS);
  const texts: Record<BriefText, string> = { question: '', thesis: '', scope: '' };
  const unknown: BriefText[] = [];
  for (const field of BRIEF_TEXTS) {
    const text = textAt(map, field);
    if (text !== undefined) texts[field] = text.toString();
    else if ((map.get(field) ?? null) !== null) unknown.push(field);
  }
  return { value: { ...value, ...texts }, unreadable: [...unreadable, ...unknown] };
}

/** The question, thesis or scope, for writing; the caller commits. */
export function briefText(doc: LoroDoc, field: BriefText): LoroText {
  return ensureText(doc.getMap('brief'), field);
}

/** Writes what has changed, `null` for what the author takes back; the caller commits. */
export function writeBrief(doc: LoroDoc, changes: Partial<BriefValues>): void {
  writeFields<BriefValues>(doc.getMap('brief'), briefFields, changes);
}
