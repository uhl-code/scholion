import { type Bytes, open } from '@scholion/crypto';
import { projectKey } from '@scholion/crypto/testing';
import { describe, expect, it } from 'vitest';
import {
  type DataFileName,
  MAX_FILE_BYTES,
  type ProjectStorage,
  readDataFile,
  writeDataFile,
} from './data-file.ts';
import { createMemoryFS } from './memory.ts';
import type { VaultFS } from './storage.ts';
import { SNAPSHOT, SNAPSHOT_CONTENT, toHex, UPDATE, UPDATE_CONTENT } from './testing/data-files.ts';

const FOLDER = 'projects/prj-0000test';
const UPDATE_NAME = 'sync/dev-0000test/1234567890123456789-3.loro';
const SNAPSHOT_NAME = 'snapshots/dev-0000test-20261230T120000.000Z.loro';
const FILES = [
  { kind: 'update', name: UPDATE_NAME, file: UPDATE, content: UPDATE_CONTENT },
  { kind: 'snapshot', name: SNAPSHOT_NAME, file: SNAPSHOT, content: SNAPSHOT_CONTENT },
] as const;
const KEY = await projectKey(1);
const PROJECT_ID = 'prj-0000test';
const NO_LIMIT = Number.MAX_SAFE_INTEGER;

const plain = (fs = createMemoryFS()): ProjectStorage => ({
  fs,
  folder: FOLDER,
  encryption: 'none',
});
const encrypted = (fs = createMemoryFS()): ProjectStorage => ({
  fs,
  folder: FOLDER,
  encryption: { projectId: PROJECT_ID, key: KEY },
});
const pathOf = (name: string): string => `${FOLDER}/.scholion/${name}`;
const refusal = (error: object): unknown => ({ ok: false, error });

async function storedBytes(fs: VaultFS, name: DataFileName): Promise<Bytes> {
  const read = await fs.read(pathOf(name), NO_LIMIT);
  if (!read.ok) throw new Error(read.error.code);
  return read.value;
}

it.each(FILES)('STO-02 the bytes of a plain $kind file are fixed', async (sample) => {
  const project = plain();
  await writeDataFile(project, sample.name, sample.file);
  const stored = toHex(await storedBytes(project.fs, sample.name));
  expect(stored).toBe(`5343484c0100${sample.content}`);
});

it.each(FILES)('ENC-01 an encrypted $kind file holds the same bytes', async (sample) => {
  const { kind, name, file, content } = sample;
  const project = encrypted();
  await writeDataFile(project, name, file);
  const stored = await storedBytes(project.fs, name);
  expect(toHex(stored.slice(0, 6))).toBe('5343484c0101');
  const opened = await open(KEY, { projectId: PROJECT_ID, kind, name }, stored);
  expect(opened.ok && toHex(opened.value)).toBe(content);
  // Neither the record nor the payload shows.
  expect(toHex(stored)).not.toContain(content.slice(64, 98));
  expect(toHex(stored)).not.toContain(toHex(file.payload));
});

describe.each([
  ['a plain project', plain, 6],
  ['an encrypted project', encrypted, 81],
])('in %s', (_, create, headerBytes) => {
  it.each(FILES)('STO-02 a file of the kind $kind is read as it was written', async (sample) => {
    const project = create();
    const written = await writeDataFile(project, sample.name, sample.file);
    expect(written).toEqual({ ok: true, value: undefined });
    const read = await readDataFile(project, sample.name);
    expect(read).toEqual({ ok: true, value: sample.file });
  });

  it('STO-02 a data file is never written over another', async () => {
    const project = create();
    await writeDataFile(project, UPDATE_NAME, UPDATE);
    const other = { ...UPDATE, payload: new Uint8Array(9) };
    const again = await writeDataFile(project, UPDATE_NAME, other);
    expect(again).toEqual(refusal({ code: 'exists' }));
    expect(await readDataFile(project, UPDATE_NAME)).toEqual({ ok: true, value: UPDATE });
  });

  it('STO-02 a partial write never yields a readable corrupt file, on any storage', async () => {
    const project = create();
    await writeDataFile(project, UPDATE_NAME, UPDATE);
    const whole = await storedBytes(project.fs, UPDATE_NAME);
    for (let length = 0; length < whole.length; length += 1) {
      // As a sync tool leaves it, or a system that was switched off before it had stored all.
      const path = pathOf(UPDATE_NAME);
      await project.fs.write(path, whole.subarray(0, length), 'replace');
      const code = length < headerBytes ? 'malformed' : 'damaged';
      expect(await readDataFile(project, UPDATE_NAME)).toEqual(refusal({ code }));
      expect(await storedBytes(project.fs, UPDATE_NAME)).toHaveLength(length);
    }
  });

  it('STO-02 a missing file is not a damaged one', async () => {
    const read = await readDataFile(create(), UPDATE_NAME);
    expect(read).toEqual(refusal({ code: 'not-found' }));
  });

  it.each(FILES)('STO-02 above its limit a $kind file is not read', async ({ kind, name }) => {
    const limits: number[] = [];
    const error = { code: 'too-large', bytes: MAX_FILE_BYTES[kind] + 1 } as const;
    const planted: VaultFS = {
      ...createMemoryFS(),
      read(_path, maxBytes) {
        limits.push(maxBytes);
        return Promise.resolve({ ok: false, error });
      },
    };
    expect(await readDataFile(create(planted), name)).toEqual(refusal(error));
    expect(limits).toEqual([MAX_FILE_BYTES[kind]]);
  });

  it('STO-02 what could not be read again is not written', async () => {
    const project = create();
    const large = { ...UPDATE, payload: new Uint8Array(MAX_FILE_BYTES.update) };
    const written = await writeDataFile(project, UPDATE_NAME, large);
    expect(written).toMatchObject({ error: { code: 'too-large' } });
    expect(await project.fs.list('')).toEqual({ ok: true, value: [] });
    // It fills and hashes a file of the largest size.
  }, 30_000);

  it.each<[string, DataFileName]>([
    ['in the folder of the other kind', SNAPSHOT_NAME],
    ['outside the folder of a device', 'sync/1-1.loro'],
    ['with a name that not every system stores', 'sync/dev-0000test/ü-1.loro'],
    ['somewhere else', 'sync/../../scholion.loro'],
  ])('STO-02 an update file is never written %s', async (_place, name) => {
    const project = create();
    await expect(writeDataFile(project, name, UPDATE)).rejects.toThrow(TypeError);
    expect(await project.fs.list('')).toEqual({ ok: true, value: [] });
  });
});

it('STO-02 a snapshot does not pass for an update file, nor the reverse', async () => {
  const { fs, ...rest } = plain();
  await writeDataFile({ fs, ...rest }, SNAPSHOT_NAME, SNAPSHOT);
  await fs.rename(pathOf(SNAPSHOT_NAME), pathOf(UPDATE_NAME));
  const read = await readDataFile({ fs, ...rest }, UPDATE_NAME);
  expect(read).toEqual(refusal({ code: 'invalid-record' }));
});

it('ENC-01 an encrypted project never takes a plain file, and the reverse', async () => {
  const fs = createMemoryFS();
  await writeDataFile(plain(fs), UPDATE_NAME, UPDATE);
  const inEncrypted = await readDataFile(encrypted(fs), UPDATE_NAME);
  expect(inEncrypted).toEqual(refusal({ code: 'not-encrypted' }));
  await fs.remove(pathOf(UPDATE_NAME));
  await writeDataFile(encrypted(fs), UPDATE_NAME, UPDATE);
  const inPlain = await readDataFile(plain(fs), UPDATE_NAME);
  expect(inPlain).toEqual(refusal({ code: 'encrypted' }));
});

it('ENC-01 an encrypted file opens only under its own name', async () => {
  const project = encrypted();
  await writeDataFile(project, UPDATE_NAME, UPDATE);
  const other = 'sync/dev-0000test/1234567890123456789-4.loro';
  await project.fs.rename(pathOf(UPDATE_NAME), pathOf(other));
  expect(await readDataFile(project, other)).toEqual(refusal({ code: 'damaged' }));
});
