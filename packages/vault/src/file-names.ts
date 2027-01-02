// What the files of Loro's data are called (docs/tech/storage-sync.md#canonical-data-files).
import type { DataFileName } from './data-file.ts';

/** An update file, by its name. */
export interface UpdateName {
  readonly name: DataFileName;
  /** Loro's ID of the session that wrote it, and how many that session had written by then. */
  readonly peer: string;
  readonly counter: number;
}

/** Without leading zeros, so that there is one name for each file. */
const UPDATE = /^(0|[1-9]\d{0,19})-([1-9]\d{0,9})\.loro$/u;

export const updateName = (
  deviceId: string,
  { peer, counter }: Omit<UpdateName, 'name'>,
): DataFileName => `sync/${deviceId}/${peer}-${String(counter)}.loro`;

/** Which file of a device's folder this is: nothing if another program has named it. */
export function readUpdateName(deviceId: string, file: string): UpdateName | undefined {
  const [, peer, counter] = UPDATE.exec(file) ?? [];
  if (peer === undefined || counter === undefined) return undefined;
  return { name: `sync/${deviceId}/${file}`, peer, counter: Number(counter) };
}

/** Everything else in these folders belongs to somebody else, such as a sync tool. */
export const isDataFile = (file: string): boolean => file.endsWith('.loro');
