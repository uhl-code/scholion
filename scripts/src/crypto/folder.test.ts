import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { differences, writeFiles } from './folder.ts';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'scholion-folder-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

const file = (...bytes: number[]): Uint8Array => Uint8Array.from(bytes);

it('M00-09d finds no difference in a folder with exactly the expected files', () => {
  const files = new Map([
    ['a/b/c.loro', file(1, 2)],
    ['empty', file()],
  ]);
  writeFiles(folder, files);
  expect(differences(folder, files)).toEqual([]);
});

it('M00-09d names every file that is missing, different or too many', () => {
  writeFiles(
    folder,
    new Map([
      ['same', file(1)],
      ['a/changed', file(1, 2)],
      ['a/extra', file()],
    ]),
  );
  const expected = new Map([
    ['same', file(1)],
    ['a/changed', file(1, 3)],
    ['a/missing', file()],
  ]);
  expect(differences(folder, expected)).toEqual([
    'a/changed has another content',
    'a/missing is missing',
    'a/extra should not be there',
  ]);
});
