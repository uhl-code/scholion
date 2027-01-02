// Commands for the sections of a work.
import { z } from 'zod';
import {
  bearSection,
  checkPlace,
  type OutlineFailure,
  type Place,
  placeSection,
  repairSection,
  sectionText,
  writeSection,
} from '../document/outline-changes.ts';
import { ensureHiddenNodes } from '../document/outline-nodes.ts';
import { purgeSections, trashSection } from '../document/trash.ts';
import { isId } from '../id.ts';
import { failure, type Result, success } from '../result.ts';
import { SECTION_TEXTS, sectionFields, type SectionId, sectionRecords } from '../schema/section.ts';
import { MAX_LENGTH } from '../schema/values.ts';
import { command, type Work } from './command.ts';
import { checkEdit, editText, textEdit, typedIn } from './text.ts';

// Zod would otherwise try `new Function`, which the CSP of the app refuses (ADR-0012).
z.config({ jitless: true });

export const sectionId = z.custom<SectionId>((value) => isId(value, 'sec'));
/** Counted without what goes there; `null`, or whatever is too large, is the end. */
export const index = z.int().nonnegative().nullable();
/** In a section, or at the top of the outline. */
const place = z.strictObject({ parent: sectionId.nullable(), index });
const placeIn = ({ parent, index }: z.infer<typeof place>): Place => ({
  parent,
  index: index ?? Infinity,
});

/** Makes a section and gives its ID. */
export const createSection = command({
  name: 'outline.createSection',
  args: z.strictObject({ title: sectionRecords.born.shape.title, place }),
  callers: ['ui'],
  prepare: ({ doc, environment }, { title, place }) => {
    const checked = checkPlace(doc, place.parent);
    return checked.ok
      ? success(bearSection(doc, { parent: place.parent, title }, environment))
      : checked;
  },
  run: ({ doc }, { place }, id): Result<SectionId, OutlineFailure> => {
    const placed = placeSection(doc, id, placeIn(place));
    return placed.ok ? success(id) : placed;
  },
});

/** Another device may have deleted it meanwhile: then it stays so, and the author learns of it. */
export const moveSection = command({
  name: 'outline.moveSection',
  args: z.strictObject({ id: sectionId, place }),
  callers: ['ui'],
  prepare: ({ doc }, { id, place }): Result<true, OutlineFailure> => {
    const area = checkPlace(doc, place.parent, id);
    if (!area.ok) return area;
    return area.value === 'outline' ? repaired(doc, id) : failure({ code: 'not-in-outline', id });
  },
  run: ({ doc }, { id, place }) => placeSection(doc, id, placeIn(place)),
});

/** Out of the trash, or back into being after its creation was undone. */
export const restoreSection = command({
  name: 'outline.restoreSection',
  args: z.strictObject({ id: sectionId, place }),
  callers: ['ui'],
  prepare: ({ doc }, { id, place }) => {
    const area = checkPlace(doc, place.parent, id);
    if (!area.ok) return area;
    // Another device was first; where it put the section, it stays.
    return area.value === 'outline' ? success(false) : repaired(doc, id);
  },
  run: ({ doc }, { id, place }, isAway) =>
    isAway ? placeSection(doc, id, placeIn(place)) : success(false),
});

/** Moves a section with all in it into the trash. */
export const deleteSection = command({
  name: 'outline.deleteSection',
  args: z.strictObject({ id: sectionId }),
  callers: ['ui'],
  prepare: ({ doc }, { id }): Result<true, OutlineFailure> => {
    const area = checkPlace(doc, null, id);
    if (!area.ok) return area;
    if (area.value !== 'outline') return failure({ code: 'not-in-outline', id });
    ensureHiddenNodes(doc);
    return repaired(doc, id);
  },
  run: ({ doc, environment }, { id }) => trashSection(doc, id, environment),
});

/**
 * Takes sections out of the trash for good, all that the author saw in it or some, each with its
 * `words` from `shownInTrash`. One that another device has brought back meanwhile stays where it is,
 * and so does one into which it has written what the author has not seen. Says which ones are gone.
 */
export const emptyTrash = command({
  name: 'outline.emptyTrash',
  args: z.strictObject({
    sections: z.array(z.strictObject({ id: sectionId, words: z.string().max(MAX_LENGTH) })),
  }),
  callers: ['ui'],
  run: ({ doc, environment }, { sections }) =>
    success(purgeSections(doc, sections, environment.now())),
});

/** Kind, status, target and a number of its own; `null` is what the author takes back. */
export const setSection = command({
  name: 'outline.setSection',
  args: z.strictObject({
    id: sectionId,
    changes: z
      .strictObject({
        kind: sectionFields.kind,
        status: sectionFields.status,
        targetWords: sectionFields.targetWords.nullable(),
        numberingOverride: sectionFields.numberingOverride.max(MAX_LENGTH).nullable(),
      })
      .partial(),
  }),
  callers: ['ui'],
  prepare: ({ doc }, { id }) => repaired(doc, id),
  run: ({ doc }, { id, changes }) => writeSection(doc, id, changes),
});

/** Writes in the title or the key statement of a section. */
export const editSectionText = command({
  name: 'outline.editText',
  args: z.strictObject({ id: sectionId, field: z.enum(SECTION_TEXTS), edit: textEdit }),
  callers: ['ui'],
  prepare: ({ doc }, { id, field, edit }) =>
    sectionText(doc, id, field, (words) => checkEdit(words, edit)),
  run: (_work, { edit }, text) => editText(text, edit),
  typed: ({ edit }, text) => typedIn(text, edit),
});

function repaired(doc: Work['doc'], id: SectionId): Result<true, OutlineFailure> {
  const done = repairSection(doc, id);
  return done.ok ? success(true) : done;
}
