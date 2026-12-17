// Opening the Yjs files of a project (M00-10b) in the phases of the Loro loader (load.ts): check
// every file's header and checksum, apply the state file, then all update files in one
// transaction, as y-indexeddb applies its stored updates, and read what the first screen shows.
//
// Unlike Loro, Yjs pays for updates that arrive before the changes they build on: it parks them
// and tries the parked ones again after every later update. Measured in M00-10f on the 300-page
// project in Chromium, the 500 updates took 10–18 ms in the order they were written, 2.1–2.4 s
// reversed or shuffled, and 1.1 s in the order Chromium lists them in the origin private file
// system. So the loader applies them as a Yjs app would: by the counter in their file names,
// which every device raises with each file it writes (updatePath in files.ts) — 11 ms.
import * as Y from 'yjs';
import { decodeFile, type ProjectFile } from '../files.ts';
import type { FirstView, LoadEnvironment, LoadPhases, SkippedFile } from '../load.ts';
import { OUTLINE, proseShape, sectionOrder } from './shape.ts';

export interface LoadedYjsProject {
  readonly doc: Y.Doc;
  readonly phases: LoadPhases;
  readonly skipped: readonly SkippedFile[];
  /** Updates that wait for changes no file holds. */
  readonly pending: boolean;
  /** The update files' paths in the order they were applied (M00-10f). */
  readonly updateOrder: readonly string[];
  readonly view: FirstView;
}

const round = (ms: number): number => Math.round(ms * 1000) / 1000;

/** The counter of an update file's name (`<peer>-<counter>.yjs`); a name without one sorts last. */
function counterOf(path: string): number {
  const counter = /-(\d+)\.[a-z]+$/.exec(path)?.[1];
  return counter === undefined ? Number.POSITIVE_INFINITY : Number(counter);
}

/** Update files by their counter, then by path: each device's files in the order it wrote them. */
export function byCounter(a: { readonly path: string }, b: { readonly path: string }): number {
  const difference = counterOf(a.path) - counterOf(b.path);
  if (difference !== 0 && !Number.isNaN(difference)) return difference;
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

/** The outline and the first section's sketch and prose, as the editor needs them. */
export function readYjsFirstView(doc: Y.Doc): FirstView {
  const sections = sectionOrder(doc.getMap(OUTLINE));
  const [firstSection] = sections;
  if (firstSection === undefined) return { sections: 0, firstSection: null, firstSectionChars: 0 };
  const content = [`sketch:${firstSection}`, `prose:${firstSection}`].map(
    (name) => JSON.stringify(proseShape(doc, name)).length,
  );
  return {
    sections: sections.length,
    firstSection,
    firstSectionChars: content.reduce((sum, chars) => sum + chars, 0),
  };
}

export async function loadYjsProject(
  files: readonly ProjectFile[],
  environment: LoadEnvironment,
): Promise<LoadedYjsProject> {
  const { crypto, now } = environment;
  const start = now();
  const decoded = await Promise.all(
    files.map(async (file) => ({ file, result: await decodeFile(crypto, file.bytes) })),
  );
  const verified = now();

  const skipped: SkippedFile[] = [];
  const states: Uint8Array[] = [];
  const updateFiles: { readonly path: string; readonly payload: Uint8Array }[] = [];
  for (const { file, result } of decoded) {
    if (!result.ok) skipped.push({ path: file.path, reason: result.reason });
    else if (result.kind === 'snapshot') states.push(result.payload);
    else updateFiles.push({ path: file.path, payload: result.payload });
  }
  updateFiles.sort(byCounter);
  const updates = updateFiles.map(({ payload }) => payload);
  // As in load.ts: the largest state file first, the others with the updates.
  states.sort((a, b) => b.length - a.length);
  const [state, ...otherStates] = states;
  const doc = new Y.Doc({ gc: false });
  if (state !== undefined) Y.applyUpdate(doc, state);
  const imported = now();
  doc.transact(() => {
    for (const update of [...otherStates, ...updates]) Y.applyUpdate(doc, update);
  });
  const merged = now();
  const view = readYjsFirstView(doc);
  const ready = now();

  return {
    doc,
    phases: {
      verifyMs: round(verified - start),
      snapshotMs: round(imported - verified),
      updatesMs: round(merged - imported),
      firstViewMs: round(ready - merged),
      totalMs: round(ready - start),
    },
    skipped,
    pending: doc.store.pendingStructs !== null || doc.store.pendingDs !== null,
    updateOrder: updateFiles.map(({ path }) => path),
    view,
  };
}
