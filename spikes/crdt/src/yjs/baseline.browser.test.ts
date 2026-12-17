// The Yjs baseline on a project small enough for a test (M00-10b): the generator writes it through
// the mirror, and its files open to the state both devices reach.
import { beforeAll, describe, expect, it } from 'vitest';
import { generateProject, type GeneratedProject, type GenerateSettings } from '../generate.ts';
import { canonicalJson } from '../json.ts';
import { loadProject } from '../load.ts';
import { startLoro } from '../loro.ts';
import { createRandom } from '../random.ts';
import { loroShape } from '../testing/loro-shape.ts';
import * as Y from 'yjs';
import { decodeFile } from '../files.ts';
import { byCounter, loadYjsProject } from './load.ts';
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
    expect(yjs.version).toMatch(/^13\.\d+\.\d+$/);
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
      // Since M00-10f the loader sorts the updates, so Yjs itself merges them here in the
      // shuffled order, updates that come before what they build on included.
      const [state, ...updates] = shuffled(
        await Promise.all(yjs.files.map((file) => decodeFile(crypto, file.bytes))),
        seed,
      ).sort(
        (a, b) => Number(b.ok && b.kind === 'snapshot') - Number(a.ok && a.kind === 'snapshot'),
      );
      const doc = new Y.Doc({ gc: false });
      doc.transact(() => {
        for (const decoded of [state, ...updates]) {
          if (decoded?.ok !== true) throw new Error('a file did not decode');
          Y.applyUpdate(doc, decoded.payload);
        }
      });
      expect(doc.store.pendingStructs).toBeNull();
      expect(doc.store.pendingDs).toBeNull();
      expect(canonicalJson(yjsShape(doc))).toBe(yjs.expectedJson);
      doc.destroy();
    }
    const compacted = await loadYjsProject([yjs.compacted], environment);
    expect(canonicalJson(yjsShape(compacted.doc))).toBe(yjs.expectedJson);
    compacted.doc.destroy();
  });

  it('M00-10f applies the update files by their counters, whatever order they come in', async () => {
    const yjs = project.yjs;
    if (yjs === undefined) throw new Error('no Yjs project');
    const [, ...updates] = yjs.files;
    const byDevice = (paths: readonly string[]): Map<string, string[]> => {
      const devices = new Map<string, string[]>();
      for (const path of paths) {
        const device = path.split('/').slice(0, -1).join('/');
        devices.set(device, [...(devices.get(device) ?? []), path]);
      }
      return devices;
    };
    for (const seed of [3, 4]) {
      const loaded = await loadYjsProject(shuffled(yjs.files, seed), environment);
      expect(loaded.updateOrder).toEqual([...updates].sort(byCounter).map((file) => file.path));
      // Each device's files come in the order that device wrote them.
      expect(byDevice(loaded.updateOrder)).toEqual(byDevice(updates.map((file) => file.path)));
      loaded.doc.destroy();
    }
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
