// The generator and loading with each engine's real WebAssembly and file system, on a project small
// enough for a test; the lab's page measures the full size (spikes/lab/src/crdt-load/).
import { beforeAll, describe, expect, it } from 'vitest';
import type { ProjectFile } from './files.ts';
import { type GeneratedProject, generateProject, type GenerateSettings } from './generate.ts';
import { canonicalJson } from './json.ts';
import { loadProject } from './load.ts';
import { loroMemory, startLoro } from './loro.ts';
import { readProjectFiles, removeProjectFiles, writeProjectFiles } from './opfs.ts';
import { createRandom } from './random.ts';

const SMALL: GenerateSettings = { pages: 10, updateFiles: 40, seed: 7 };
const now = (): number => performance.now();
const environment = { crypto, now };

let project: GeneratedProject;

beforeAll(async () => {
  await startLoro(now);
  project = await generateProject(SMALL, { crypto });
}, 60_000);

function shuffled<T>(items: readonly T[], seed: number): T[] {
  const random = createRandom(seed);
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = random.int(0, index);
    [copy[index], copy[other]] = [copy[other] as T, copy[index] as T];
  }
  return copy;
}

describe('starting Loro', () => {
  it('M00-10 loads the web build, its WebAssembly compiled while streaming in', async () => {
    const startup = await startLoro(now);
    expect(startup).toMatchObject({
      version: '1.21.2',
      contentType: 'application/wasm',
      streaming: true,
    });
    expect(startup.url).toMatch(/loro_wasm_bg.*\.wasm$/);
    expect(startup.totalMs).toBeGreaterThan(0);
  });
});

describe('the synthetic project', () => {
  it('M00-10 holds the text of its pages, an outline in three levels and the records', () => {
    const { document } = project.stats;
    expect(document.words.prose).toBeGreaterThan(SMALL.pages * 350 * 0.95);
    expect(document.words.prose).toBeLessThan(SMALL.pages * 350 * 1.05);
    expect(document.sections).toBe(7);
    expect(document.footnotes).toBeGreaterThan(0);
    expect(document.citations).toBeGreaterThan(0);
    expect(document.sketchBlocks).toBeGreaterThan(document.sections * 4);
    expect(document.sentences.deleted).toBeGreaterThan(0);
    expect(document.sentences.versions).toBeGreaterThan(
      document.sentences.active + document.sentences.deleted,
    );
    expect(document.sources).toBeGreaterThan(0);
  });

  it('M00-10 is one snapshot and the update files of two devices', () => {
    const [snapshot, ...updates] = project.files;
    expect(snapshot?.path).toMatch(/^\.scholion\/snapshots\/dev-[0-9a-z]{8}-\d{8}T\d{6}Z\.loro$/);
    expect(updates).toHaveLength(SMALL.updateFiles);
    const devices = new Set(updates.map(({ path }) => path.split('/')[2]));
    expect(devices.size).toBe(2);
    for (const { path } of updates) {
      expect(path).toMatch(/^\.scholion\/sync\/dev-[0-9a-z]{8}\/\d+-\d+\.loro$/);
    }
    // A fresh peer for every session, plus one for each device after the snapshot.
    expect(project.stats.peers).toBe(project.stats.sessions);
  });

  it('M00-10 is the same project for the same seed', async () => {
    const again = await generateProject(SMALL, { crypto });
    expect(again.expectedJson).toBe(project.expectedJson);
    expect(again.stats).toEqual(project.stats);
  }, 60_000);
});

describe('loading the project', () => {
  it('M00-10 the snapshot and every update file, in any order, give the merged state', async () => {
    for (const files of [project.files, shuffled(project.files, 1)]) {
      const loaded = await loadProject(files, environment);
      expect(loaded.skipped).toEqual([]);
      expect(loaded.pending).toBe(false);
      expect(canonicalJson(loaded.doc.toJSON())).toBe(project.expectedJson);
      expect(loaded.view.sections).toBe(project.stats.document.sections);
      expect(loaded.view.firstSection).toMatch(/^sec-/);
      expect(loaded.view.firstSectionChars).toBeGreaterThan(100);
      loaded.doc.free();
    }
  });

  it('M00-10 the compacted snapshot alone gives the same state', async () => {
    const loaded = await loadProject([project.compacted], environment);
    expect(canonicalJson(loaded.doc.toJSON())).toBe(project.expectedJson);
    loaded.doc.free();
  });

  it('M00-10 a damaged file is skipped and reported; files that need it wait', async () => {
    const damage = (file: ProjectFile): ProjectFile => {
      const bytes = new Uint8Array(file.bytes);
      bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 0xff;
      return { path: file.path, bytes };
    };
    // The first update of one device: its later files depend on it.
    const [snapshot, first, ...rest] = project.files;
    if (snapshot === undefined || first === undefined) throw new Error('no files');
    const loaded = await loadProject([snapshot, damage(first), ...rest], environment);
    expect(loaded.skipped).toEqual([{ path: first.path, reason: 'checksum' }]);
    expect(loaded.pending).toBe(true);
    expect(loaded.view.sections).toBe(project.stats.document.sections);
    loaded.doc.free();
  });

  it('M00-10 reports what Loro holds in memory', async () => {
    const loaded = await loadProject(project.files, environment);
    const memory = loroMemory();
    expect(memory.liveDocuments).toBeGreaterThanOrEqual(1);
    expect(memory.wasmLinearBytes).toBeGreaterThanOrEqual(memory.allocatedBytes);
    expect(memory.allocatedBytes).toBeGreaterThan(0);
    loaded.doc.free();
  });
});

describe('the origin private file system', () => {
  it('M00-10 keeps the files in the folders of the vault format', async () => {
    const root = await navigator.storage.getDirectory();
    try {
      await writeProjectFiles(root, 'm00-10-test', project.files);
      const read = await readProjectFiles(root, 'm00-10-test');
      const byPath = (files: readonly ProjectFile[]): [string, number[]][] =>
        files
          .map((file): [string, number[]] => [file.path, Array.from(file.bytes)])
          .sort(([a], [b]) => (a < b ? -1 : 1));
      expect(byPath(read)).toEqual(byPath(project.files));
      // Writing again replaces the folder: no file of an earlier project remains.
      await writeProjectFiles(root, 'm00-10-test', project.files.slice(0, 2));
      expect(await readProjectFiles(root, 'm00-10-test')).toHaveLength(2);
    } finally {
      await removeProjectFiles(root, 'm00-10-test');
    }
    await expect(readProjectFiles(root, 'm00-10-test')).rejects.toThrow();
  });

  it('M00-10f reads the files of one CRDT only: Loro by default, Yjs when asked', async () => {
    const root = await navigator.storage.getDirectory();
    const [loro, other] = project.files;
    if (loro === undefined || other === undefined) throw new Error('the project has no files');
    const yjs = { path: other.path.replace(/\.loro$/, '.yjs'), bytes: other.bytes };
    try {
      await writeProjectFiles(root, 'm00-10f-test', [loro, yjs]);
      expect((await readProjectFiles(root, 'm00-10f-test')).map((file) => file.path)).toEqual([
        loro.path,
      ]);
      expect(
        (await readProjectFiles(root, 'm00-10f-test', 'yjs')).map((file) => file.path),
      ).toEqual([yjs.path]);
    } finally {
      await removeProjectFiles(root, 'm00-10f-test');
    }
  });
});
