// Opening and storing projects (`@scholion/vault/project`). An entry of its own, because it brings
// Loro along, which the first screen does not wait for (docs/tech/architecture.md#instant-start).
export {
  type FileNotice,
  type LoadFailure,
  type Loading,
  type LoadOptions,
  loadProject,
} from './load-project.ts';
export { type Note, noteIn, Precaution } from './precaution.ts';
export { ProjectWriter, type SaveOptions, type SaveState } from './save-project.ts';
export { inSlices } from './slices.ts';
