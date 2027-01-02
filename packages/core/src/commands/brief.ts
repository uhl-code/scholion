// Commands for what a work must achieve (the brief).
import type { LoroText } from 'loro-crdt';
import { z } from 'zod';
import { briefText, readBrief, writeBrief } from '../document/brief.ts';
import { type Result, success } from '../result.ts';
import { BRIEF_TEXTS, briefFields } from '../schema/brief.ts';
import { MAX_LENGTH } from '../schema/values.ts';
import { command } from './command.ts';
import { checkEdit, editText, type Locked, type Outdated, textEdit, typedIn } from './text.ts';

// Zod would otherwise try `new Function`, which the CSP of the app refuses (ADR-0012).
z.config({ jitless: true });

/** Audience, deadline, limits and the like; `null` is what the author takes back. */
export const setBrief = command({
  name: 'brief.set',
  args: z
    .strictObject({
      audience: briefFields.audience.max(MAX_LENGTH).nullable(),
      deadline: briefFields.deadline.nullable(),
      wordLimit: briefFields.wordLimit.nullable(),
      wordLimitCountsFootnotes: briefFields.wordLimitCountsFootnotes,
      pageLimit: briefFields.pageLimit.nullable(),
      citationStyleId: briefFields.citationStyleId.nullable(),
      templateId: briefFields.templateId.nullable(),
      numberingScheme: briefFields.numberingScheme.nullable(),
    })
    .partial(),
  callers: ['ui'],
  run: ({ doc }, changes) => {
    writeBrief(doc, changes);
    return success(null);
  },
});

/** Writes in the question, the thesis or the scope. */
export const editBriefText = command({
  name: 'brief.editText',
  args: z.strictObject({ field: z.enum(BRIEF_TEXTS), edit: textEdit }),
  callers: ['ui'],
  prepare: ({ doc }, { field, edit }): Result<LoroText, Locked | Outdated> => {
    // Checked before a text is made where none is, or only plain words.
    const edited = checkEdit(readBrief(doc).value[field], edit);
    return edited.ok ? briefText(doc, field) : edited;
  },
  run: (_work, { edit }, text) => editText(text, edit),
  typed: ({ edit }, text) => typedIn(text, edit),
});
