// Files as somebody could forge them who knows how Loro writes them. Loro's own checksum finds
// damage only: anybody can compute it.

/** Four letters, twelve bytes of zeros, the checksum, two bytes that say of which kind it is. */
const HEADER = 22;
const CHECKSUM = 16;
const CHECKED = 20;
/** Where the first block of a state begins. */
const BLOCK = 5;
/** "LORO", read as a number. */
const SEED = 0x4f524f4c;

/** The history of one snapshot with the state of the other. */
export function withStateOf(snapshot: Uint8Array, other: Uint8Array): Uint8Array {
  const [history = new Uint8Array()] = partsOf(snapshot);
  const [, ...state] = partsOf(other);
  return join(snapshot, [history, ...state]);
}

/**
 * The same with one byte of its state changed, and with checksums that fit. Takes small snapshots
 * only, whose state is in one block: it begins behind four letters and a version, and its own
 * checksum follows it.
 */
export function withStateByte(snapshot: Uint8Array, index: number, byte: number): Uint8Array {
  const [history = new Uint8Array(), state = new Uint8Array(), ...rest] = partsOf(snapshot);
  const changed = state.slice();
  const view = viewOf(changed);
  let end = BLOCK;
  while (view.getUint32(end, true) !== xxh32(state.subarray(BLOCK, end), SEED)) end += 1;
  changed[BLOCK + (index % (end - BLOCK))] = byte;
  view.setUint32(end, xxh32(changed.subarray(BLOCK, end), SEED), true);
  return join(snapshot, [history, changed, ...rest]);
}

/** An update with one byte of its changes changed, and with a checksum that fits. */
export function withUpdateByte(update: Uint8Array, index: number, byte: number): Uint8Array {
  const bytes = update.slice();
  bytes[HEADER + (index % (bytes.length - HEADER))] = byte;
  viewOf(bytes).setUint32(CHECKSUM, xxh32(bytes.subarray(CHECKED), SEED), true);
  return bytes;
}

/** The history, the state, and the state at the beginning of a shallow one, each behind its length. */
function partsOf(snapshot: Uint8Array): readonly Uint8Array[] {
  const view = viewOf(snapshot);
  const parts: Uint8Array[] = [];
  for (let at = HEADER; at < snapshot.length;) {
    const start = at + 4;
    at = start + view.getUint32(at, true);
    parts.push(snapshot.slice(start, at));
  }
  return parts;
}

function join(header: Uint8Array, parts: readonly Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + 4 + part.length, HEADER);
  const bytes = new Uint8Array(length);
  const view = viewOf(bytes);
  bytes.set(header.subarray(0, HEADER));
  let at = HEADER;
  for (const part of parts) {
    view.setUint32(at, part.length, true);
    bytes.set(part, at + 4);
    at += 4 + part.length;
  }
  view.setUint32(CHECKSUM, xxh32(bytes.subarray(CHECKED), SEED), true);
  return bytes;
}

const viewOf = ({ buffer, byteOffset, length }: Uint8Array): DataView =>
  new DataView(buffer, byteOffset, length);

/** xxHash, 32 bits: https://github.com/Cyan4973/xxHash/blob/dev/doc/xxhash_spec.md */
function xxh32(bytes: Uint8Array, seed: number): number {
  const [p1, p2, p3, p4, p5] = [0x9e3779b1, 0x85ebca77, 0xc2b2ae3d, 0x27d4eb2f, 0x165667b1];
  const rotate = (value: number, by: number): number => (value << by) | (value >>> (32 - by));
  const view = viewOf(bytes);
  let at = 0;
  let hash = (seed + p5) | 0;
  if (bytes.length >= 16) {
    const lanes = [seed + p1 + p2, seed + p2, seed, seed - p1];
    for (; at <= bytes.length - 16; at += 16) {
      for (const [lane, value] of lanes.entries()) {
        const word = Math.imul(view.getUint32(at + 4 * lane, true), p2);
        lanes[lane] = Math.imul(rotate((value + word) | 0, 13), p1);
      }
    }
    const turns = [1, 7, 12, 18];
    hash = lanes.reduce((sum, value, lane) => (sum + rotate(value, turns[lane] ?? 0)) | 0, 0);
  }
  hash = (hash + bytes.length) | 0;
  for (; at <= bytes.length - 4; at += 4) {
    hash = Math.imul(rotate((hash + Math.imul(view.getUint32(at, true), p3)) | 0, 17), p4);
  }
  for (const byte of bytes.subarray(at)) {
    hash = Math.imul(rotate((hash + Math.imul(byte, p5)) | 0, 11), p1);
  }
  hash = Math.imul(hash ^ (hash >>> 15), p2);
  hash = Math.imul(hash ^ (hash >>> 13), p3);
  return (hash ^ (hash >>> 16)) >>> 0;
}
