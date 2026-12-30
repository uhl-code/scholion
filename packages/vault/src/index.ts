// Storage adapters, update logs, snapshots, the Markdown/YAML mirror and archives
// (docs/tech/storage-sync.md, docs/tech/vault-format.md).
export { createMemoryFS, type MemoryFSOptions } from './memory.ts';
export { isVaultFolder, isVaultPath } from './paths.ts';
export type { StorageEntry, StorageError, VaultFS, WriteMode } from './storage.ts';
