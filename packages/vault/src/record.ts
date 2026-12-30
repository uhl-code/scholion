// What an update file or a snapshot holds behind its header: a checksum, the metadata record and
// Loro's bytes (docs/tech/storage-sync.md#metadata-record). The layout is fixed; any change is a
// new format version.
import { type Bytes, failure, type Result, sha256, success } from '@scholion/crypto';

const CHECKSUM_BYTES = 32;
const KIND_AT = CHECKSUM_BYTES;
const PEER_AT = KIND_AT + 1;
const COUNTER_AT = PEER_AT + 8;
const VERSIONS_AT = COUNTER_AT + 4;
const FIRST_VERSION_AT = VERSIONS_AT + 4;
const VERSION_BYTES = 12;

const KINDS = { update: 1, snapshot: 2 } as const;
const MAX_PEER = 0xffff_ffff_ffff_ffffn;
const MAX_COUNTER = 0xffff_ffff;
/** Loro counts the operations of a peer in 32 bits with a sign. */
const MAX_OPERATIONS = 0x7fff_ffff;
/**
 * Ten sessions a day for seventy years. Without a limit the entries of a crafted file, which cost
 * far more time and memory than the bytes they are read from, would hold the app up.
 */
const MAX_VERSIONS = 262_144;

export type DataFileKind = keyof typeof KINDS;

export interface DataFile {
  readonly kind: DataFileKind;
  /** Loro's ID of the session that wrote the file, in decimal digits without leading zeros. */
  readonly peer: string;
  /**
   * The number of the last update file of this peer whose operations are in here, from 1: for an
   * update file its own, for a snapshot 0 if the session has not written any.
   */
  readonly counter: number;
  /**
   * How many operations of each peer there are up to the end of this file: for a snapshot of every
   * peer, for an update file only of those that have operations in it.
   */
  readonly versions: ReadonlyMap<string, number>;
  /** What Loro exported. */
  readonly payload: Bytes;
}

export type ContentError =
  /** Changed or cut off since it was written. */
  | { readonly code: 'damaged' }
  /** Unharmed, but no program that keeps to the format writes such a record. */
  | { readonly code: 'invalid-record' };

export async function writeContent(file: DataFile): Promise<Bytes> {
  const { kind, peer, counter, versions, payload } = file;
  if (versions.size > MAX_VERSIONS) {
    throw new RangeError('A metadata record does not take that many versions.');
  }
  const sorted = [...versions].map(([id, operations]) => ({ id: peerNumber(id), operations }));
  sorted.sort((one, other) => (one.id < other.id ? -1 : 1));
  if (
    !isCounter(kind, counter) ||
    sorted.some(({ operations }) => !Number.isInteger(operations) || !isCount(operations))
  ) {
    throw new RangeError('A number does not fit into the metadata record.');
  }

  const payloadAt = FIRST_VERSION_AT + sorted.length * VERSION_BYTES;
  const content = new Uint8Array(payloadAt + payload.length);
  const view = new DataView(content.buffer);
  view.setUint8(KIND_AT, KINDS[kind]);
  view.setBigUint64(PEER_AT, peerNumber(peer));
  view.setUint32(COUNTER_AT, counter);
  view.setUint32(VERSIONS_AT, sorted.length);
  for (const [index, { id, operations }] of sorted.entries()) {
    view.setBigUint64(FIRST_VERSION_AT + index * VERSION_BYTES, id);
    view.setUint32(FIRST_VERSION_AT + index * VERSION_BYTES + 8, operations);
  }
  content.set(payload, payloadAt);
  content.set(await checksum(content));
  return content;
}

/** The payload is a view on `content`. */
export async function readContent(
  content: Bytes,
  kind: DataFileKind,
): Promise<Result<DataFile, ContentError>> {
  if (content.length < FIRST_VERSION_AT) return failure({ code: 'damaged' });
  const expected = await checksum(content);
  if (expected.some((byte, index) => byte !== content[index])) {
    return failure({ code: 'damaged' });
  }

  const view = new DataView(content.buffer, content.byteOffset, content.byteLength);
  const counter = view.getUint32(COUNTER_AT);
  const count = view.getUint32(VERSIONS_AT);
  const payloadAt = FIRST_VERSION_AT + count * VERSION_BYTES;
  if (
    view.getUint8(KIND_AT) !== KINDS[kind] ||
    !isCounter(kind, counter) ||
    count > MAX_VERSIONS ||
    payloadAt > content.length
  ) {
    return failure({ code: 'invalid-record' });
  }
  const versions = new Map<string, number>();
  let previous = -1n;
  for (let at = FIRST_VERSION_AT; at < payloadAt; at += VERSION_BYTES) {
    const id = view.getBigUint64(at);
    const operations = view.getUint32(at + 8);
    // In ascending order, so that there is one way to write a record and no peer comes twice.
    if (id <= previous || !isCount(operations)) return failure({ code: 'invalid-record' });
    versions.set(id.toString(), operations);
    previous = id;
  }
  const peer = view.getBigUint64(PEER_AT).toString();
  return success({ kind, peer, counter, versions, payload: content.subarray(payloadAt) });
}

function checksum(content: Bytes): Promise<Bytes> {
  return sha256(content.subarray(CHECKSUM_BYTES));
}

function isCounter(kind: DataFileKind, counter: number): boolean {
  return (
    Number.isInteger(counter) && counter >= (kind === 'update' ? 1 : 0) && counter <= MAX_COUNTER
  );
}

function isCount(operations: number): boolean {
  return operations >= 1 && operations <= MAX_OPERATIONS;
}

function peerNumber(peer: string): bigint {
  const number = /^(?:0|[1-9]\d{0,19})$/u.test(peer) ? BigInt(peer) : -1n;
  if (number < 0n || number > MAX_PEER) throw new RangeError('Not a peer ID.');
  return number;
}
