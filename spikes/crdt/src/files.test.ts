import { describe, expect, it } from 'vitest';
import {
  decodeFile,
  encodeFile,
  fileStamp,
  HEADER_BYTES,
  snapshotPath,
  updatePath,
} from './files.ts';

const payload = new Uint8Array([1, 2, 3, 250, 251, 252]);

describe('the file header', () => {
  it('M00-10 carries magic, version, suite, kind, length and SHA-256 before the payload', async () => {
    const bytes = await encodeFile(crypto, 'snapshot', payload);
    expect(bytes).toHaveLength(HEADER_BYTES + payload.length);
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe('SCHL');
    expect([...bytes.subarray(4, 8)]).toEqual([1, 0, 1, 0]);
    expect(new DataView(bytes.buffer).getUint32(8)).toBe(payload.length);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', payload));
    expect([...bytes.subarray(12, HEADER_BYTES)]).toEqual([...digest]);
    expect(await decodeFile(crypto, bytes)).toEqual({ ok: true, kind: 'snapshot', payload });
    expect(await decodeFile(crypto, await encodeFile(crypto, 'update', payload))).toMatchObject({
      ok: true,
      kind: 'update',
    });
  });

  it('M00-10 refuses a file whose header or payload does not hold', async () => {
    const good = await encodeFile(crypto, 'update', payload);
    const changed = (index: number, value: number): Uint8Array<ArrayBuffer> => {
      const bytes = new Uint8Array(good);
      bytes[index] = value;
      return bytes;
    };
    const cases: [Uint8Array<ArrayBuffer>, string][] = [
      [good.slice(0, 10), 'magic'],
      [changed(0, 0x54), 'magic'],
      [changed(4, 2), 'version'],
      [changed(5, 1), 'suite'],
      [changed(6, 7), 'kind'],
      [changed(11, 99), 'length'],
      [good.slice(0, -1), 'length'],
      [changed(HEADER_BYTES + 2, 0), 'checksum'],
      [changed(20, (good[20] ?? 0) ^ 1), 'checksum'],
    ];
    for (const [bytes, reason] of cases) {
      expect(await decodeFile(crypto, bytes), reason).toEqual({ ok: false, reason });
    }
  });
});

describe('file names', () => {
  it('M00-10 follow the folders of storage-sync.md, without characters file systems refuse', () => {
    const at = new Date(Date.UTC(2026, 11, 7, 8, 5, 9, 123));
    expect(fileStamp(at)).toBe('20261207T080509Z');
    expect(snapshotPath('dev-abcd1234', at)).toBe(
      '.scholion/snapshots/dev-abcd1234-20261207T080509Z.loro',
    );
    expect(updatePath('dev-abcd1234', 9_007_199_254_740_993n, 12)).toBe(
      '.scholion/sync/dev-abcd1234/9007199254740993-12.loro',
    );
  });
});
