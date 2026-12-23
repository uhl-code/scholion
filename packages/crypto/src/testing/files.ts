// Files to manipulate in tests: a key, a place, and an encrypted file taken apart and put together.
import type { FilePlace } from '../envelope.ts';
import { importProjectKey, type ProjectKey } from '../project-key.ts';
import type { Bytes } from '../result.ts';

export const HEADER_BYTES = 81;
export const SEGMENT_BYTES = 65_536;
export const SEALED_SEGMENT_BYTES = SEGMENT_BYTES + 16;

export const PLACE: FilePlace = {
  projectId: 'prj-0000test',
  kind: 'update',
  name: 'sync/dev-0000test/1-1.loro',
};

/** The same key for the same `seed`. */
export function projectKey(seed: number, epoch = 0): Promise<ProjectKey> {
  return importProjectKey(new Uint8Array(32).fill(seed), epoch);
}

/** Bytes that differ from segment to segment, so that a swapped segment is a different one. */
export function contentOfLength(length: number, seed = 0): Bytes {
  const content = new Uint8Array(length);
  for (let index = 0; index < length; index += 1) content[index] = index + seed + (index >> 16);
  return content;
}

export interface Parts {
  readonly header: Bytes;
  readonly segments: readonly Bytes[];
}

export function takeApart(file: Bytes): Parts {
  const segments: Bytes[] = [];
  for (let start = HEADER_BYTES; start < file.length; start += SEALED_SEGMENT_BYTES) {
    segments.push(file.slice(start, start + SEALED_SEGMENT_BYTES));
  }
  return { header: file.slice(0, HEADER_BYTES), segments };
}

export function putTogether({ header, segments }: Parts): Bytes {
  const file = new Uint8Array(
    segments.reduce((length, segment) => length + segment.length, header.length),
  );
  let at = header.length;
  file.set(header);
  for (const segment of segments) {
    file.set(segment, at);
    at += segment.length;
  }
  return file;
}

/** The segment at a place that has one. */
export function segmentAt({ segments }: Parts, index: number): Bytes {
  const segment = segments[index];
  if (segment === undefined) throw new Error(`No segment ${String(index)}.`);
  return segment;
}

export function withBitFlipped(bytes: Bytes, bit: number): Bytes {
  const changed = bytes.slice();
  const at = bit >> 3;
  changed[at] = (changed[at] ?? 0) ^ (1 << (bit & 7));
  return changed;
}

/** `toEqual` compares a large file number by number, which is slow. */
export function sameBytes(one: Bytes, other: Bytes): boolean {
  if (one.length !== other.length) return false;
  for (let index = 0; index < one.length; index += 1) {
    if (one[index] !== other[index]) return false;
  }
  return true;
}
