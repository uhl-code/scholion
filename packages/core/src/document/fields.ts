// Maps whose fields are read one by one, because another device, another version of the app or a
// faulty file may have put anything there: one wrong value costs that field, never the others.
import { isContainer, type LoroMap, LoroText } from 'loro-crdt';
import type { z } from 'zod';

/** What a map says, and the fields whose value this version does not understand. */
export interface Reading<Value> {
  /** Every field, with its default where the map has nothing or something else. */
  readonly value: Value;
  /** They stay in the document as they are until the author changes them. */
  readonly unreadable: readonly (keyof Value)[];
}

/** Nobody writes a longer value; a small file can hold one that fills the memory. */
const MAX_LENGTH = 10_000;
const isTooLong = (value: unknown): boolean =>
  typeof value === 'string' && value.length > MAX_LENGTH;
/** An empty field, `null` and an empty text say the same: nothing. */
const isNothing = (value: unknown): boolean =>
  value === undefined || value === null || value === '';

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
  changes: Partial<Value>,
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
      if (stored !== value) map.set(field, value);
    } else if (!isNothing(stored) || stored === '') {
      map.delete(field);
    }
  });
}

/** The text in a field, `undefined` where there is none or something else. */
export function textAt(map: LoroMap, field: string): LoroText | undefined {
  const stored = map.get(field);
  return stored instanceof LoroText ? stored : undefined;
}

/**
 * The text in a field, for writing. Where there is none it is made so that two devices which make it
 * at the same time share it (docs/tech/data-model.md#document-layout); something else gives way. If a
 * text was there before that, Loro brings its words back: they were another device's loss.
 */
export function ensureText(map: LoroMap, field: string): LoroText {
  const text = textAt(map, field);
  if (text !== undefined) return text;
  if (map.get(field) !== undefined) map.delete(field);
  return map.ensureMergeableText(field);
}
