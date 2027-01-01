// Storage adapters, update logs, snapshots, the Markdown/YAML mirror and archives
// (docs/tech/storage-sync.md, docs/tech/vault-format.md).
export {
  type DataFileError,
  type DataFileName,
  MAX_FILE_BYTES,
  type ProjectStorage,
  readDataFile,
  writeDataFile,
} from './data-file.ts';
export { connectStorage, type StorageConnection, type StorageWorker } from './connect-storage.ts';
export { createMemoryFS, type MemoryFSOptions } from './memory.ts';
export { isVaultFolder, isVaultPath } from './paths.ts';
export {
  joinProject,
  type PageVisibility,
  type ProjectSeat,
  type SeatError,
  type SeatEvents,
  type SeatRefusal,
} from './project-seat.ts';
export type { ContentError, DataFile, DataFileKind } from './record.ts';
export type { StorageEntry, StorageError, VaultFS, WriteMode } from './storage.ts';
