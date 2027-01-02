// The document of a project (`@scholion/core/document`). An entry of its own, because it brings Loro
// and its WebAssembly along: the app shows its first screen before it loads them
// (docs/tech/architecture.md#instant-start).
export { briefText, readBrief, writeBrief } from './brief.ts';
export type { Reading } from './fields.ts';
export { addPacks, readMeta, writeMeta } from './meta.ts';
export { createProject, type NewProject, openProject, type OpenFailure } from './project.ts';
export type { Brief, BriefText, BriefValues } from '../schema/brief.ts';
export { FORMAT_VERSION, type ProjectMeta } from '../schema/meta.ts';
