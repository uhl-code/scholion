// Reads and writes the canonical files of a project, its update files and snapshots
// (docs/tech/storage-sync.md#canonical-data-files): plain ones, and encrypted ones through
// packages/crypto.
import {
  type Bytes,
  failure,
  type FileKind,
  type HeaderError,
  open,
  type OpenError,
  plainHeader,
  type ProjectKey,
  readHeader,
  type Result,
  seal,
  success,
} from '@scholion/crypto';
import { inFolder } from './paths.ts';
import {
  type ContentError,
  type DataFile,
  type DataFileKind,
  readContent,
  writeContent,
} from './record.ts';
import type { StorageError, VaultFS } from './storage.ts';

const MIB = 1_048_576;

/**
 * The largest file of each kind, as it is stored. Above it nothing is read, because anyone with
 * access to a synced folder can put a file there, and nothing is written either.
 */
export const MAX_FILE_BYTES: Readonly<Record<FileKind, number>> = {
  update: 64 * MIB,
  snapshot: 256 * MIB,
  attachment: 512 * MIB,
  'change-set': 16 * MIB,
  'mirror-map': 16 * MIB,
  'search-index': 64 * MIB,
};

export interface ProjectStorage {
  readonly fs: VaultFS;
  /** Where the project is in it, '' for the root. */
  readonly folder: string;
  /** Never left out, so that a forgotten key cannot put a plain file into an encrypted project. */
  readonly encryption: 'none' | { readonly projectId: string; readonly key: ProjectKey };
}

/** The path inside `.scholion/`. Its first folder says of which kind the file is. */
export type DataFileName = `sync/${string}` | `snapshots/${string}`;

/** As the app names them; what it finds in a folder can have any name. */
const OWN_NAME = /^(?:sync\/[\w-]+\/[\w-]+|snapshots\/[\w.-]+)\.loro$/u;

export type DataFileError =
  | StorageError
  | HeaderError
  | OpenError
  | ContentError
  /** An encrypted file in a project that is taken for a plain one. */
  | { readonly code: 'encrypted' };

/** Whatever is wrong with the file, it stays as it is. */
export async function readDataFile(
  project: ProjectStorage,
  name: DataFileName,
): Promise<Result<DataFile, DataFileError>> {
  const kind = kindOf(name);
  const file = await project.fs.read(pathOf(project, name), MAX_FILE_BYTES[kind]);
  if (!file.ok) return file;
  const content = await contentOf(project, name, file.value);
  return content.ok ? readContent(content.value, kind) : content;
}

/** Writes a new file; these are never changed, so one with this name is an error (`exists`). */
export async function writeDataFile(
  project: ProjectStorage,
  name: DataFileName,
  file: DataFile,
): Promise<Result<undefined, StorageError>> {
  const { encryption } = project;
  const kind = kindOf(name);
  if (!OWN_NAME.test(name) || file.kind !== kind) {
    throw new TypeError('A data file has another name or is in another folder.');
  }
  const content = await writeContent(file);
  const bytes =
    encryption === 'none'
      ? behindPlainHeader(content)
      : await seal(encryption.key, { projectId: encryption.projectId, kind, name }, content);
  if (bytes.length > MAX_FILE_BYTES[kind]) {
    return failure({ code: 'too-large', bytes: bytes.length });
  }
  return project.fs.write(pathOf(project, name), bytes, 'create');
}

async function contentOf(
  { encryption }: ProjectStorage,
  name: DataFileName,
  file: Bytes,
): Promise<Result<Bytes, DataFileError>> {
  // Refuses a plain file: what is not encrypted is not this project's own.
  if (encryption !== 'none') {
    const place = { projectId: encryption.projectId, kind: kindOf(name), name };
    return open(encryption.key, place, file);
  }
  const header = readHeader(file);
  if (!header.ok) return header;
  if (header.value.suite !== 0) return failure({ code: 'encrypted' });
  return success(file.subarray(header.value.length));
}

function kindOf(name: DataFileName): DataFileKind {
  return name.startsWith('sync/') ? 'update' : 'snapshot';
}

function behindPlainHeader(content: Bytes): Bytes {
  const header = plainHeader();
  const file = new Uint8Array(header.length + content.length);
  file.set(header);
  file.set(content, header.length);
  return file;
}

function pathOf({ folder }: ProjectStorage, name: DataFileName): string {
  return inFolder(folder, `.scholion/${name}`);
}
