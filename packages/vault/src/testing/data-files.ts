// Files to store and to spoil in tests.
import { type Bytes, sha256 } from '@scholion/crypto';
import type { DataFile } from '../record.ts';
import { bytesOf } from './contract.ts';

export const UPDATE: DataFile = {
  kind: 'update',
  peer: '1234567890123456789',
  counter: 3,
  versions: new Map([['1234567890123456789', 42]]),
  payload: bytesOf(5),
};

export const SNAPSHOT: DataFile = {
  kind: 'snapshot',
  peer: '7',
  counter: 0,
  versions: new Map([
    ['18446744073709551615', 1],
    ['7', 2_147_483_647],
    ['1234567890123456789', 42],
  ]),
  payload: bytesOf(3),
};

/**
 * The two as they are stored behind a header: checksum, kind, peer, counter, number of versions,
 * versions, payload. Put together from the specification without this package; the checksums are
 * those of Python's hashlib.
 */
export const UPDATE_CONTENT = [
  '109b20db843052c83544d8ee74ce5d530a8d1d37101e53c4c10fe03fc43b1e4e',
  ...['01', '112210f47de98115', '00000003', '00000001'],
  '112210f47de981150000002a',
  '001f3e5d7c',
].join('');
export const SNAPSHOT_CONTENT = [
  '5c414b9647b1e181f89b215014bf48afe012f52b008720dcd5524b3da13f7274',
  ...['02', '0000000000000007', '00000000', '00000003'],
  ...['00000000000000077fffffff', '112210f47de981150000002a', 'ffffffffffffffff00000001'],
  '001f3e',
].join('');

/** Puts the right checksum in front of a content that someone has changed. */
export async function withChecksum(content: Bytes): Promise<Bytes> {
  const changed = content.slice();
  changed.set(await sha256(changed.subarray(32)));
  return changed;
}

export function toHex(bytes: Bytes): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
