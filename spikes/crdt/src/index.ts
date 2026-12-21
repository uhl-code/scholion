// CRDT spike (M00-10, ADR-0003): a synthetic project, its files, and loading them with Loro; the
// Yjs baseline (M00-10b) loads from `@scholion/spike-crdt/yjs`.
export { insertNode, insertTextRun, type PmNode, rootNode } from './doc.ts';
export {
  decodeFile,
  encodeFile,
  type FileExtension,
  type FileKind,
  type ProjectFile,
  snapshotPath,
  updatePath,
} from './files.ts';
export {
  type DeviceDocuments,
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
export { countWords, createRandom, type Random, sentenceWords } from './random.ts';
export type { YjsProject, YjsStats } from './yjs/baseline.ts';
