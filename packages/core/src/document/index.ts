// The document of a project (`@scholion/core/document`). An entry of its own, because it brings Loro
// and its WebAssembly along: the app shows its first screen before it loads them
// (docs/tech/architecture.md#instant-start).
export { briefText, readBrief, writeBrief } from './brief.ts';
export type { Reading } from './fields.ts';
export { addPacks, readMeta, writeMeta } from './meta.ts';
export {
  bearSection,
  type Changed,
  type OutlineFailure,
  type Place,
  placeSection,
  rescueStranded,
  sectionText,
  trashSection,
  writeSection,
} from './outline-changes.ts';
export { ensureHiddenNodes } from './outline-nodes.ts';
export {
  type Outline,
  readOutline,
  type Section,
  shownInTrash,
  type Stranded,
  strandedSections,
} from './outline.ts';
export { createProject, type NewProject, openProject, type OpenFailure } from './project.ts';
export type { Brief, BriefText, BriefValues } from '../schema/brief.ts';
export {
  type Birth,
  SECTION_KINDS,
  SECTION_STATUSES,
  type SectionId,
  type SectionKind,
  type SectionStatus,
  type SectionText,
  type SectionValues,
} from '../schema/section.ts';
export { FORMAT_VERSION, type ProjectMeta } from '../schema/meta.ts';
