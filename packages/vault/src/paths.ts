// Which paths a storage adapter takes (docs/tech/storage-sync.md#paths). Checked in every adapter,
// because it is the last place before the file system: paths also come from archives, synced
// folders and AI answers.

/** What NTFS, ext4 and APFS all store. */
const MAX_NAME_BYTES = 255;

/** Of a whole path: what macOS takes, and more folders than any project has. */
const MAX_PATH_BYTES = 1_024;
const MAX_PARTS = 32;

/** Control characters, halves of surrogate pairs, and what Windows forbids or reads as syntax. */
const FORBIDDEN = /[\p{Cc}\p{Cs}"*:<>?\\|]/u;

/** Windows opens a device under these names, whatever the ending, in every folder. */
const WINDOWS_DEVICE = /^(?:aux|con|conin\$|conout\$|nul|prn|(?:com|lpt)[0-9¹²³]) *(?:\.|$)/iu;

/**
 * Other ways into a file on some system: the short name that Windows gives a long one
 * (`SCHOLI~1`), and the second part of a file on macOS.
 */
const SECOND_NAME = /^(?:[^.~]{1,6}~\d{1,6}(?:\..{0,3})?|\.\.namedfork)$/iu;

/** What only the app writes. */
const OWN_NAMES: readonly string[] = ['.scholion', 'scholion.json'];

/** What a write that has not finished is called, next to the file it will become. */
const TEMPORARY = /^\.scholion-[0-9a-z]+\.tmp$/iu;

/**
 * Whether a path names a file inside the storage on every system: relative, without `.`, `..` or
 * empty parts, and without names that some system refuses, changes or reads in another way. Two
 * paths can still be one file where a system does not tell upper from lower case; only for the
 * app's own `.scholion` and `scholion.json` is every other spelling refused.
 */
export function isVaultPath(path: string): boolean {
  if (bytesIn(path) > MAX_PATH_BYTES) return false;
  const parts = path.split('/');
  return parts.length <= MAX_PARTS && parts.every(isPortableName);
}

/** {@link isVaultPath}, or '' for the root. */
export function isVaultFolder(folder: string): boolean {
  return folder === '' || isVaultPath(folder);
}

/** Adapters hide these files; no path may name one. */
export function isTemporaryName(name: string): boolean {
  return TEMPORARY.test(name);
}

/** `id` is made of digits and lower-case letters. */
export function temporaryName(id: string): string {
  return `.scholion-${id}.tmp`;
}

/** The folder of a valid path, '' for the root. */
export function folderOf(path: string): string {
  return path.slice(0, Math.max(0, path.lastIndexOf('/')));
}

/** The last part of a path. */
export function nameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

export function inFolder(folder: string, name: string): string {
  return folder === '' ? name : `${folder}/${name}`;
}

function isPortableName(name: string): boolean {
  return (
    name !== '' &&
    // Covers `.` and `..`. Windows drops dots and spaces at the end, so `.. ` would become `..`.
    !/[. ]$/u.test(name) &&
    !FORBIDDEN.test(name) &&
    !WINDOWS_DEVICE.test(name) &&
    !SECOND_NAME.test(name) &&
    !isTemporaryName(name) &&
    !(OWN_NAMES.includes(folded(name)) && !OWN_NAMES.includes(name)) &&
    bytesIn(name) <= MAX_NAME_BYTES
  );
}

const bytesIn = (text: string): number => new TextEncoder().encode(text).length;

/** The same for all names that some file system takes for one. */
function folded(name: string): string {
  return name
    .normalize('NFKC')
    .replace(/\p{Default_Ignorable_Code_Point}/gu, '')
    .toLowerCase();
}
