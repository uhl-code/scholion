// CRDT spike (M00-10, ADR-0003): a synthetic project, its files, and loading them with Loro.
export {
  decodeFile,
  encodeFile,
  type FileKind,
  type ProjectFile,
  snapshotPath,
  updatePath,
} from './files.ts';
export {
  GENERATE_DEFAULTS,
  type GenerateEnvironment,
  type GeneratedProject,
  type GenerateSettings,
  generateProject,
  type ProjectStats,
  SHAPE,
} from './generate.ts';
export { canonicalJson, type DocumentStats, documentStats } from './json.ts';
export {
  type FirstView,
  type LoadedProject,
  type LoadPhases,
  loadProject,
  readFirstView,
  type SkippedFile,
} from './load.ts';
export { type LoroStartup, loroMemory, type MemoryUse, startLoro } from './loro.ts';
export { canWriteFiles, readProjectFiles, removeProjectFiles, writeProjectFiles } from './opfs.ts';
