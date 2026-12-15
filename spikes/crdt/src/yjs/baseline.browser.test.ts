// The Yjs baseline on a project small enough for a test (M00-10b): the generator writes it through
// the mirror, and its files open to the state both devices reach.
import { beforeAll, describe, expect, it } from 'vitest';
import { generateProject, type GeneratedProject, type GenerateSettings } from '../generate.ts';
import { canonicalJson } from '../json.ts';
import { loadProject } from '../load.ts';
import { startLoro } from '../loro.ts';
import { createRandom } from '../random.ts';
import { loroShape } from '../testing/loro-shape.ts';
import { loadYjsProject } from './load.ts';
import { type Shape, yjsShape } from './shape.ts';

const SMALL: GenerateSettings = { pages: 10, updateFiles: 40, seed: 7, yjs: true };
const now = (): number => performance.now();
const environment = { crypto, now };

let project: GeneratedProject;
const devices: { loro: string; yjs: string }[] = [];

beforeAll(async () => {
  await startLoro(now);
  project = await generateProject(SMALL, {
    crypto,
    inspect: (documents) => {
      for (const { loro, yjs } of documents) {
        if (yjs === undefined) throw new Error('no Yjs document');
        devices.push({
          loro: canonicalJson(loroShape(loro)),
          yjs: canonicalJson(yjsShape(yjs)),
        });
      }
    },
  });
}, 120_000);

function shuffled<T>(items: readonly T[], seed: number): T[] {
  const random = createRandom(seed);
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = random.int(0, index);
    [copy[index], copy[other]] = [copy[other] as T, copy[index] as T];
  }
  return copy;
}

/** Every string of a shape, split into characters and sorted: what two orders of typing share. */
function characters(shape: Shape | undefined, into: string[] = []): string[] {
  if (typeof shape === 'string') {
    for (const character of shape) into.push(character);
  } else if (Array.isArray(shape)) for (const item of shape) characters(item as Shape, into);
  else if (shape !== null && typeof shape === 'object' && !(shape instanceof Uint8Array)) {
    for (const item of Object.values(shape)) characters(item, into);
  }
  return into;
}

describe('the Yjs baseline', () => {
  it('M00-10b mirrors what each device writes into its Yjs document', () => {
    expect(devices).toHaveLength(2);
    for (const device of devices) expect(device.yjs).toBe(device.loro);
  });

  it('M00-10b leaves the Loro project as it is without the mirror', async () => {
    const alone = await generateProject({ ...SMALL, yjs: false }, { crypto });
    expect(alone.files.map((file) => file.path)).toEqual(project.files.map((file) => file.path));
    alone.files.forEach((file, index) => {
      expect(file.bytes, file.path).toEqual(project.files[index]?.bytes);
    });
  }, 120_000);

  it('M00-10b writes the same files as Loro: one state file and an update file per batch', () => {
    const yjs = project.yjs;
    expect(yjs).toBeDefined();
    if (yjs === undefined) return;
    expect(yjs.files).toHaveLength(project.files.length);
    expect(yjs.files.map((file) => file.path)).toEqual(
      project.files.map((file) => file.path.replace(/\.loro$/, '.yjs')),
    );
    expect(yjs.stats.updateFiles).toBe(SMALL.updateFiles);
    expect(yjs.stats.largestUpdateBytes).toBeGreaterThan(0);
    expect(yjs.stats.clients).toBe(project.stats.peers);
    expect(yjs.stats.versionBytes).toBeGreaterThan(0);
  });

  it('M00-10b opens the Yjs files in any order to the merged state', async () => {
    const yjs = project.yjs;
    if (yjs === undefined) throw new Error('no Yjs project');
    for (const seed of [1, 2]) {
      const loaded = await loadYjsProject(shuffled(yjs.files, seed), environment);
      expect(loaded.skipped).toEqual([]);
      expect(loaded.pending).toBe(false);
      expect(canonicalJson(yjsShape(loaded.doc))).toBe(yjs.expectedJson);
      expect(loaded.view.sections).toBe(project.stats.document.sections);
      expect(loaded.view.firstSectionChars).toBeGreaterThan(0);
      loaded.doc.destroy();
    }
    const compacted = await loadYjsProject([yjs.compacted], environment);
    expect(canonicalJson(yjsShape(compacted.doc))).toBe(yjs.expectedJson);
    compacted.doc.destroy();
  });

  it('M00-10b holds after merging what Loro holds, concurrent typing perhaps in another order', async () => {
    const yjs = project.yjs;
    if (yjs === undefined) throw new Error('no Yjs project');
    const loro = await loadProject(project.files, environment);
    const loroState = loroShape(loro.doc);
    loro.doc.free();
    const yjsState = JSON.parse(yjs.expectedJson) as Record<string, Shape>;
    expect(Object.keys(yjsState).sort()).toEqual(Object.keys(loroState).sort());
    for (const root of Object.keys(loroState)) {
      expect(characters(yjsState[root]).sort().join(''), root).toBe(
        characters(loroState[root]).sort().join(''),
      );
    }
  });
});
