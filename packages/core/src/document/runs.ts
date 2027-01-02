// A text as runs of words with the same formatting: what the editor, the mirror and exports take.
import type { LoroText, Value } from 'loro-crdt';
import type { ZodType } from 'zod';
import { type Formatting, formatting } from '../schema/marks.ts';

export interface Run {
  readonly text: string;
  readonly marks: Formatting;
  /** Marks this version does not know, or whose value it does not understand; they stay. */
  readonly unknown: Readonly<Record<string, Value>>;
}

const known: ReadonlyMap<string, ZodType> = new Map(Object.entries(formatting));

export function readRuns(text: LoroText): readonly Run[] {
  return text.toDelta().flatMap(({ insert, attributes = {} }) => {
    if (insert === undefined) return [];
    const marks: [string, unknown][] = [];
    const unknown: [string, Value][] = [];
    for (const [name, value] of Object.entries(attributes as Record<string, Value>)) {
      const read = known.get(name)?.safeParse(value);
      if (read?.success === true) marks.push([name, read.data]);
      else unknown.push([name, value]);
    }
    return [
      { text: insert, marks: Object.fromEntries(marks), unknown: Object.fromEntries(unknown) },
    ];
  });
}
