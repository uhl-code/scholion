import { projectKey } from '@scholion/crypto/testing';
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { type ProjectStorage, readDataFile, writeDataFile } from './data-file.ts';
import { createMemoryFS } from './memory.ts';
import type { DataFile } from './record.ts';

const NAMES = {
  update: 'sync/dev-0000test/1-1.loro',
  snapshot: 'snapshots/dev-0000test-20261230T120000.000Z.loro',
} as const;
const KEY = await projectKey(1);

const peer = fc.bigInt({ min: 0n, max: 2n ** 64n - 1n }).map(String);
const dataFile: fc.Arbitrary<DataFile> = fc.record({
  kind: fc.constantFrom('update', 'snapshot'),
  peer,
  counter: fc.integer({ min: 1, max: 2 ** 32 - 1 }),
  versions: fc
    .array(fc.tuple(peer, fc.integer({ min: 1, max: 2 ** 31 - 1 })), { maxLength: 8 })
    .map((entries) => new Map(entries)),
  payload: fc.uint8Array({ maxLength: 200 }).map((bytes) => new Uint8Array(bytes)),
});
const project = fc.boolean().map((isEncrypted): ProjectStorage => ({
  fs: createMemoryFS(),
  folder: '',
  encryption: isEncrypted ? { projectId: 'prj-0000test', key: KEY } : 'none',
}));

it('STO-02 every data file is read as it was written', async () => {
  await fc.assert(
    fc.property(project, dataFile, async (storage, file) => {
      const name = NAMES[file.kind];
      expect((await writeDataFile(storage, name, file)).ok).toBe(true);
      const read = await readDataFile(storage, name);
      expect(read).toEqual({ ok: true, value: file });
      const peers = read.ok ? [...read.value.versions.keys()].map(BigInt) : [];
      expect(peers).toEqual(peers.toSorted((one, other) => (one < other ? -1 : 1)));
    }),
  );
});

it('STO-02 a file with any bit changed is refused', async () => {
  await fc.assert(
    fc.property(project, dataFile, fc.nat(), async (storage, file, place) => {
      const name = NAMES[file.kind];
      const path = `.scholion/${name}`;
      await writeDataFile(storage, name, file);
      const read = await storage.fs.read(path, 10_000);
      if (!read.ok) throw new Error(read.error.code);
      const bit = place % (read.value.length * 8);
      read.value[bit >> 3] = (read.value[bit >> 3] ?? 0) ^ (1 << (bit & 7));
      await storage.fs.write(path, read.value, 'replace');
      expect((await readDataFile(storage, name)).ok).toBe(false);
    }),
  );
});
