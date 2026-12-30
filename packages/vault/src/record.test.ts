import { describe, expect, it } from 'vitest';
import { type DataFile, readContent, writeContent } from './record.ts';
import {
  SNAPSHOT,
  SNAPSHOT_CONTENT,
  toHex,
  UPDATE,
  UPDATE_CONTENT,
  withChecksum,
} from './testing/data-files.ts';

describe('STO-02 the content of a data file', () => {
  it.each<[string, DataFile, string]>([
    ['an update', UPDATE, UPDATE_CONTENT],
    ['a snapshot, with its peers in order', SNAPSHOT, SNAPSHOT_CONTENT],
  ])('has fixed bytes: %s', async (_, file, bytes) => {
    const content = await writeContent(file);
    expect(toHex(content)).toBe(bytes);
    expect(await readContent(content, file.kind)).toEqual({ ok: true, value: file });
  });

  it('may be a part of a larger buffer', async () => {
    const content = await writeContent(UPDATE);
    const buffer = new Uint8Array(content.length + 9);
    buffer.set(content, 6);
    expect(await readContent(buffer.subarray(6, 6 + content.length), 'update')).toEqual({
      ok: true,
      value: UPDATE,
    });
  });

  it('may have neither operations nor bytes from Loro', async () => {
    const empty: DataFile = { ...SNAPSHOT, versions: new Map(), payload: new Uint8Array(0) };
    expect(await readContent(await writeContent(empty), 'snapshot')).toEqual({
      ok: true,
      value: empty,
    });
  });

  it.each<[string, DataFile, number, readonly number[]]>([
    ['another kind', UPDATE, 32, [2]],
    ['an unknown kind', UPDATE, 32, [3]],
    ['an update file without a number', UPDATE, 41, [0, 0, 0, 0]],
    ['more versions than there are bytes', UPDATE, 45, [0, 0, 0, 2]],
    ['endless versions', UPDATE, 45, [0xff, 0xff, 0xff, 0xff]],
    ['a peer without operations', UPDATE, 57, [0, 0, 0, 0]],
    ['more operations than Loro counts', UPDATE, 57, [0x80, 0, 0, 0]],
    ['a peer twice', SNAPSHOT, 61, [0, 0, 0, 0, 0, 0, 0, 7]],
    ['peers out of order', SNAPSHOT, 61, [0, 0, 0, 0, 0, 0, 0, 6]],
  ])('is refused with the right checksum but %s', async (_, file, at, bytes) => {
    const content = await writeContent(file);
    content.set(bytes, at);
    const read = await readContent(await withChecksum(content), file.kind);
    expect(read).toEqual({ ok: false, error: { code: 'invalid-record' } });
  });

  it('has no more versions than anyone needs', async () => {
    const versions = new Map(Array.from({ length: 262_145 }, (_, peer) => [String(peer), 1]));
    await expect(writeContent({ ...SNAPSHOT, versions })).rejects.toThrow(RangeError);
    versions.delete('0');
    const content = await writeContent({ ...SNAPSHOT, versions });
    const read = await readContent(content, 'snapshot');
    expect(read.ok && read.value.versions.size).toBe(262_144);
    // One more than allowed, and nothing else wrong with it.
    const larger = new Uint8Array(content.length + 12);
    larger.set(content);
    const view = new DataView(larger.buffer);
    view.setUint32(45, 262_145);
    view.setBigUint64(49 + 262_144 * 12, 262_145n);
    view.setUint32(49 + 262_144 * 12 + 8, 1);
    const error = { code: 'invalid-record' };
    expect(await readContent(await withChecksum(larger), 'snapshot')).toEqual({ ok: false, error });
    // Half a second of work, ten times that on a busy machine of the CI.
  }, 30_000);

  it.each<[string, Partial<DataFile>]>([
    ['a peer that is no number', { peer: 'dev-0' }],
    ['a peer with a zero in front', { peer: '01' }],
    ['a peer above 64 bits', { peer: '18446744073709551616' }],
    ['no number', { counter: 0 }],
    ['a number above 32 bits', { counter: 0x1_0000_0000 }],
    ['a number that is not whole', { counter: 1.5 }],
    ['a peer without operations', { versions: new Map([['1', 0]]) }],
    ['half an operation', { versions: new Map([['1', 1.5]]) }],
    ['more operations than Loro counts', { versions: new Map([['1', 0x8000_0000]]) }],
  ])('is never written with %s', async (_, wrong) => {
    await expect(writeContent({ ...UPDATE, ...wrong })).rejects.toThrow(RangeError);
  });
});
