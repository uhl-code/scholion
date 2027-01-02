// The formatting that words can have, in a sketch, in prose and in every small text
// (docs/tech/editor.md#prose-schema).
import { z } from 'zod';
import { languageTag } from './values.ts';

// Zod would otherwise try `new Function`, which the CSP of the app refuses (ADR-0012).
z.config({ jitless: true });

const isOn = z.literal(true);

/** An address that opens in the browser or the mail program, and nothing that could run. */
export const linkTarget = z
  .string()
  .max(2_000, { abort: true })
  .regex(/^(?:https?:\/\/|mailto:)[^\s\p{Cc}]+$/iu);

export const formatting = {
  bold: isOn,
  italic: isOn,
  underline: isOn,
  strike: isOn,
  code: isOn,
  highlight: isOn,
  sub: isOn,
  sup: isOn,
  smallCaps: isOn,
  /** The language of words in another one. */
  lang: languageTag,
  link: linkTarget,
};
export type Formatting = {
  readonly [Name in keyof typeof formatting]?: z.infer<(typeof formatting)[Name]>;
};
