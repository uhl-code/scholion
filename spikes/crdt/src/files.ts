// Project files as docs/tech/storage-sync.md#canonical-data-files lays them out, with a header
// reduced to what loading needs: magic `SCHL`, format version, suite 0 (plain), kind, payload
// length and the SHA-256 of the payload. Peer, counter and version vector stay in the file name
// or out: the spike imports every update file, which is idempotent; the full header follows with
// the storage foundation (M00-09).

export type FileKind = 'update' | 'snapshot';

export interface ProjectFile {
  /** Relative to the project folder, e.g. `.scholion/sync/<deviceId>/<peerId>-<counter>.loro`. */
  readonly path: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

export type DecodedFile =
  | { readonly ok: true; readonly kind: FileKind; readonly payload: Uint8Array<ArrayBuffer> }
  | {
      readonly ok: false;
      readonly reason: 'magic' | 'version' | 'suite' | 'kind' | 'length' | 'checksum';
    };

const MAGIC = [0x53, 0x43, 0x48, 0x4c]; // "SCHL"
const FORMAT_VERSION = 1;
const SUITE_PLAIN = 0;
const KINDS: readonly FileKind[] = ['update', 'snapshot'];
const DIGEST_BYTES = 32;
export const HEADER_BYTES = 12 + DIGEST_BYTES;

async function sha256(crypto: Crypto, data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data));
}

export async function encodeFile(
  crypto: Crypto,
  kind: FileKind,
  payload: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = new Uint8Array(HEADER_BYTES + payload.length);
  const view = new DataView(bytes.buffer);
  bytes.set(MAGIC, 0);
  view.setUint8(4, FORMAT_VERSION);
  view.setUint8(5, SUITE_PLAIN);
  view.setUint8(6, KINDS.indexOf(kind));
  view.setUint32(8, payload.length);
  bytes.set(payload, HEADER_BYTES);
  bytes.set(await sha256(crypto, bytes.subarray(HEADER_BYTES)), 12);
  return bytes;
}

/** Reads the header and checks the payload against its SHA-256. */
export async function decodeFile(
  crypto: Crypto,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<DecodedFile> {
  if (bytes.length < HEADER_BYTES || MAGIC.some((byte, index) => bytes[index] !== byte)) {
    return { ok: false, reason: 'magic' };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint8(4) !== FORMAT_VERSION) return { ok: false, reason: 'version' };
  if (view.getUint8(5) !== SUITE_PLAIN) return { ok: false, reason: 'suite' };
  const kind = KINDS[view.getUint8(6)];
  if (kind === undefined) return { ok: false, reason: 'kind' };
  if (view.getUint32(8) !== bytes.length - HEADER_BYTES) return { ok: false, reason: 'length' };
  const payload = bytes.subarray(HEADER_BYTES);
  const digest = await sha256(crypto, payload);
  const expected = bytes.subarray(12, HEADER_BYTES);
  if (digest.some((byte, index) => byte !== expected[index])) {
    return { ok: false, reason: 'checksum' };
  }
  return { ok: true, kind, payload };
}

/** `2026-01-01T08:00:00.000Z` → `20260101T080000Z`: no characters a file system refuses. */
export function fileStamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

/** Loro's files; the Yjs baseline (M00-10b) writes the same files as `.yjs`. */
export type FileExtension = 'loro' | 'yjs';

export const snapshotPath = (
  deviceId: string,
  at: Date,
  extension: FileExtension = 'loro',
): string => `.scholion/snapshots/${deviceId}-${fileStamp(at)}.${extension}`;

export const updatePath = (
  deviceId: string,
  peer: bigint,
  counter: number,
  extension: FileExtension = 'loro',
): string => `.scholion/sync/${deviceId}/${peer.toString()}-${String(counter)}.${extension}`;
