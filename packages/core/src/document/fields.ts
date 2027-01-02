// Maps whose fields are read one by one, because another device, another version of the app or a
// faulty file may have put anything there: one wrong value costs that field, never the others.
import { isContainer, type LoroMap, LoroText } from 'loro-crdt';
import type { z } from 'zod';
import { MAX_LENGTH } from '../schema/values.ts';

/** What a map says, and the fields whose value this version does not understand. */
export interface Reading<Value> {
  /** Every field, with its default where the map has nothing or something else. */
  readonly value: Value;
  /** They stay in the document as they are until the author changes them. */
  readonly unreadable: readonly (keyof Value)[];
}

const isTooLong = (value: unknown): boolean =>
  typeof value === 'string' && value.length > MAX_LENGTH;
/** An empty field, `null` and an empty text say the same: nothing. */
const isNothing = (value: unknown): boolean =>
  value === undefined || value === null || value === '';

/** New values for some fields; what is undefined stays as it is. */
export type Changes<Value> = { readonly [Field in keyof Value]?: Value[Field] | undefined };

type Schemas<Value> = { readonly [Field in keyof Value]: z.ZodType<Value[Field] & {}> };

/** Reads the fields that hold one value each. */
export function readFields<Value extends object>(
  map: LoroMap,
  schemas: Schemas<Value>,
  defaults: Value,
): { value: Value; unreadable: (keyof Value)[] } {
  const value = { ...defaults };
  const unreadable: (keyof Value)[] = [];
  for (const field of Object.keys(schemas) as (keyof Value & string)[]) {
    const stored = map.get(field);
    if (isNothing(stored)) continue;
    const read =
      isContainer(stored) || isTooLong(stored) ? undefined : schemas[field].safeParse(stored);
    if (read?.success === true) value[field] = read.data;
    else unreadable.push(field);
  }
  return { value, unreadable };
}

/**
 * Writes the fields that differ from what is there, and takes out those that now say nothing. Loro
 * writes a change also for a value taken away where none was. A value the schema refuses is a mistake
 * in our code, because commands check what they are given with the same schema first; then nothing
 * is written at all.
 */
export function writeFields<Value extends object>(
  map: LoroMap,
  schemas: Schemas<Value>,
  defaults: Value,
  changes: Changes<Value>,
): void {
  const fields = (Object.keys(changes) as (keyof Value & string)[]).filter(
    (field) => changes[field] !== undefined,
  );
  const values = fields.map((field) => {
    const change = changes[field];
    if (isTooLong(change)) throw new Error(`Too long for ${field}`);
    return isNothing(change) ? undefined : schemas[field].parse(change);
  });
  fields.forEach((field, index) => {
    const value = values[index];
    const stored = map.get(field);
    if (value !== undefined) {
      const says = isNothing(stored) ? defaults[field] : stored;
      if (says !== value) map.set(field, value);
    } else if (!isNothing(stored) || stored === '') {
      map.delete(field);
    }
  });
}

/**
 * Whether there is something in place of a text that is neither one nor plain words. A newer version
 * may understand it, so nobody writes over it.
 */
export function isLockedText(map: LoroMap, field: string): boolean {
  const stored = map.get(field);
  return !isNothing(stored) && typeof stored !== 'string' && !(stored instanceof LoroText);
}

/**
 * Reads the fields that hold a text. Another program may have written plain words; something else is
 * read as empty and named.
 */
export function readTexts<Field extends string>(
  map: LoroMap,
  fields: readonly Field[],
): { texts: Record<Field, string>; unreadable: Field[] } {
  const unreadable: Field[] = [];
  const texts = fields.map((field) => {
    const stored = map.get(field);
    if (stored instanceof LoroText) return [field, stored.toString()] as const;
    if (isLockedText(map, field)) unreadable.push(field);
    return [field, typeof stored === 'string' ? stored : ''] as const;
  });
  return { texts: Object.fromEntries(texts) as Record<Field, string>, unreadable };
}

/**
 * Makes the text in a field where it is missing. The caller commits with an origin that undo leaves
 * out, before the author writes: undoing the first word would otherwise take the field away, with
 * what another device has written there meanwhile (M01-01a).
 *
 * Two devices that do so at the same time share the text (docs/tech/data-model.md#document-layout).
 * Plain words go into it, and stand there twice if both devices had them. If a text was there before
 * them, Loro brings back what it said: nobody took that away on purpose.
 */
export function ensureText(map: LoroMap, field: string): LoroText {
  const stored = map.get(field);
  if (stored instanceof LoroText) return stored;
  if (isLockedText(map, field)) throw new Error(`Something else in ${field}: isLockedText`);
  if (stored !== undefined) map.delete(field);
  const text = map.ensureMergeableText(field);
  if (typeof stored === 'string' && stored !== '') text.insert(0, stored);
  return text;
}

/** A text for writing into it. */
export function textIn(map: LoroMap, field: string): LoroText {
  const stored = map.get(field);
  if (!(stored instanceof LoroText)) throw new Error(`No text in ${field}: repair it first`);
  return stored;
}
