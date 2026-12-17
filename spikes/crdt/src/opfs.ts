// The project's files in the origin private file system, in the folders storage-sync.md names
// (`.scholion/snapshots/`, `.scholion/sync/<deviceId>/`), written and read from the main thread.
// The app will read them in its storage worker; for loading, the cost of reading is the same.
import type { FileExtension, ProjectFile } from './files.ts';

/** Whether files can be written here: Safari has offered `createWritable` only in recent versions. */
export function canWriteFiles(): boolean {
  return (
    typeof FileSystemFileHandle !== 'undefined' &&
    'createWritable' in FileSystemFileHandle.prototype
  );
}

async function folder(
  root: FileSystemDirectoryHandle,
  parts: readonly string[],
  create: boolean,
): Promise<FileSystemDirectoryHandle> {
  let current = root;
  for (const part of parts) current = await current.getDirectoryHandle(part, { create });
  return current;
}

/** Replaces the folder `name` in `root` with the project's files. */
export async function writeProjectFiles(
  root: FileSystemDirectoryHandle,
  name: string,
  files: readonly ProjectFile[],
): Promise<void> {
  await removeProjectFiles(root, name);
  const project = await root.getDirectoryHandle(name, { create: true });
  const folders = new Map<string, Promise<FileSystemDirectoryHandle>>();
  await Promise.all(
    files.map(async ({ path, bytes }) => {
      const parts = path.split('/');
      const fileName = parts.pop();
      if (fileName === undefined || parts.some((part) => part === '' || part === '..')) {
        throw new Error(`unexpected file path ${path}`);
      }
      const key = parts.join('/');
      let parent = folders.get(key);
      if (parent === undefined) {
        parent = folder(project, parts, true);
        folders.set(key, parent);
      }
      const handle = await (await parent).getFileHandle(fileName, { create: true });
      const writable = await handle.createWritable();
      await writable.write(bytes);
      await writable.close();
    }),
  );
}

async function readFolder(
  directory: FileSystemDirectoryHandle,
  prefix: string,
  extension: FileExtension,
): Promise<ProjectFile[]> {
  const reads: Promise<ProjectFile[]>[] = [];
  for await (const [name, handle] of directory.entries()) {
    const path = `${prefix}${name}`;
    if (handle instanceof FileSystemDirectoryHandle) {
      reads.push(readFolder(handle, `${path}/`, extension));
    } else if (handle instanceof FileSystemFileHandle && name.endsWith(`.${extension}`)) {
      reads.push(
        handle
          .getFile()
          .then((file) => file.arrayBuffer())
          .then((buffer) => [{ path, bytes: new Uint8Array(buffer) }]),
      );
    }
  }
  return (await Promise.all(reads)).flat();
}

/**
 * Every `.loro` file below `.scholion/` of the project folder `name`, in no particular order; the
 * Yjs baseline's `.yjs` files with `extension` (M00-10f).
 */
export async function readProjectFiles(
  root: FileSystemDirectoryHandle,
  name: string,
  extension: FileExtension = 'loro',
): Promise<ProjectFile[]> {
  const scholion = await folder(root, [name, '.scholion'], false);
  return readFolder(scholion, '.scholion/', extension);
}

export async function removeProjectFiles(
  root: FileSystemDirectoryHandle,
  name: string,
): Promise<void> {
  try {
    await root.removeEntry(name, { recursive: true });
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  }
}
