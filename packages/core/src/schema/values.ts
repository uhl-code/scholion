// Forms of single values that several parts of a project share.
import { z } from 'zod';

// Zod would otherwise try `new Function`, which the CSP of the app refuses (ADR-0012).
z.config({ jitless: true });

/** Nobody writes a longer value; a small file can hold one that fills the memory. */
export const MAX_LENGTH = 10_000;

/** A place in a tree, as Loro names it: the counter and the peer of the change that made the node. */
export type TreeNodeId = `${number}@${number}`;

export const treeNodeId = z.custom<TreeNodeId>((value) => {
  const parts = typeof value === 'string' ? /^(\d{1,10})@(\d{1,20})$/.exec(value) : null;
  // Loro throws at numbers beyond its 32 and 64 bits.
  return parts !== null && Number(parts[1]) < 2 ** 31 && BigInt(parts[2] ?? '') < 2n ** 64n;
});

/**
 * The name of something that comes with the app or a pack: a discipline pack, a template, a citation
 * style, a numbering scheme. It may become part of a file name or a key of an object, so it has no
 * dots and slashes, and is no name that Windows keeps for devices or that every object has.
 */
export const catalogId = z
  .string()
  // A very long one must not reach the expression: it overflows the stack.
  .max(100, { abort: true })
  .regex(/^(?!(?:con|prn|aux|nul|com\d|lpt\d|constructor)$)[a-z0-9]+(?:-[a-z0-9]+)*$/);

/**
 * A language tag that every `Intl` function takes, whether or not anything knows the language. It
 * says nothing beside the language, script, region and variant, such as a calendar for all dates.
 */
export const languageTag = z
  .string()
  .max(35, { abort: true })
  .refine((tag) => {
    try {
      const locale = new Intl.Locale(tag);
      return locale.baseName === locale.toString();
    } catch {
      return false;
    }
  });
