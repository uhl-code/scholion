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
  repairSection,
  rescueStranded,
  sectionText,
  writeSection,
} from './outline-changes.ts';
export { ensureHiddenNodes } from './outline-nodes.ts';
export {
  type Outline,
  readOutline,
  type Section,
  type Stranded,
  strandedSections,
} from './outline.ts';
export {
  createProject,
  type NewProject,
  openProject,
  type OpenFailure,
  type ProjectDocument,
  ProjectLoader,
  type TakeFailure,
  type Unreadable,
  type Versions,
  versionsIn,
} from './project.ts';
export { type Broken, brokenBy, type Ended } from './ended.ts';
export type { Run } from './runs.ts';
export {
  bearBlock,
  type BlockPlace,
  blockText,
  removeBlock,
  repairBlock,
  showBlock,
  type SketchFailure,
  writeBlock,
} from './sketch-changes.ts';
export { blockIds, ensureSketchRoots } from './sketch-nodes.ts';
export {
  type Block,
  type BlockRef,
  readSketch,
  readSketches,
  type Sketch,
  type Sketches,
} from './sketch.ts';
export {
  BLOCK_TYPES,
  type BlockId,
  type BlockType,
  type BlockValues,
  MAX_DEPTH,
} from '../schema/block.ts';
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
export type { Formatting } from '../schema/marks.ts';
export { FORMAT_VERSION, type ProjectMeta } from '../schema/meta.ts';
export {
  type Shown,
  shownInTrash,
  TRASH_DAYS,
  type TrashedSection,
  trashSection,
} from './trash.ts';
