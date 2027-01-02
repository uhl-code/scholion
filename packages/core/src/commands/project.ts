// Commands for what a project says about itself.
import { z } from 'zod';
import { ensurePacks, addPacks as addTo, readMeta, writeMeta } from '../document/meta.ts';
import { failure, success } from '../result.ts';
import { MAX_PACKS, metaFields, packIds } from '../schema/meta.ts';
import { MAX_LENGTH } from '../schema/values.ts';
import { command } from './command.ts';

// Zod would otherwise try `new Function`, which the CSP of the app refuses (ADR-0012).
z.config({ jitless: true });

export const renameProject = command({
  name: 'project.rename',
  args: z.strictObject({ title: z.string().max(MAX_LENGTH) }),
  callers: ['ui'],
  run: ({ doc }, { title }) => {
    writeMeta(doc, { title });
    return success(null);
  },
});

/** The language of the work, not of the app. */
export const setContentLanguage = command({
  name: 'project.setContentLanguage',
  args: z.strictObject({ contentLang: metaFields.contentLang }),
  callers: ['ui'],
  run: ({ doc }, { contentLang }) => {
    writeMeta(doc, { contentLang });
    return success(null);
  },
});

/** Switches on discipline packs. */
export const addPacks = command({
  name: 'project.addPacks',
  args: z.strictObject({ ids: packIds }),
  callers: ['ui'],
  prepare: ({ doc }, { ids }) => {
    const known = new Set(readMeta(doc).value.packIds);
    const all = new Set([...known, ...ids]);
    if (all.size > MAX_PACKS) {
      return failure({ code: 'too-many-packs' as const, limit: MAX_PACKS });
    }
    if (all.size > known.size) ensurePacks(doc);
    return success(null);
  },
  run: ({ doc }, { ids }) => {
    addTo(doc, ids);
    return success(null);
  },
});
