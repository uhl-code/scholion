// Loading a project as docs/tech/storage-sync.md#canonical-data-files describes it: check every
// file's header and checksum, import the snapshot, then all update files in one batch, and read
// what the first screen shows — the outline and the first section. Files that fail their check
// are skipped and reported, never deleted.
import { LoroDoc } from 'loro-crdt/web';
import { decodeFile, type DecodedFile, type ProjectFile } from './files.ts';

export interface LoadPhases {
  /** Headers and SHA-256 of every file. */
  readonly verifyMs: number;
  readonly snapshotMs: number;
  readonly updatesMs: number;
  /** The outline and the first section's sketch and prose, as the editor needs them. */
  readonly firstViewMs: number;
  readonly totalMs: number;
}

export interface SkippedFile {
  readonly path: string;
  readonly reason: Extract<DecodedFile, { ok: false }>['reason'];
}

export interface FirstView {
  readonly sections: number;
  readonly firstSection: string | null;
  /** Characters of the first section's sketch and prose as JSON: proof they were read. */
  readonly firstSectionChars: number;
}

export interface LoadedProject {
  readonly doc: LoroDoc;
  readonly phases: LoadPhases;
  readonly skipped: readonly SkippedFile[];
  /** Update files that wait for operations no file holds. */
  readonly pending: boolean;
  readonly view: FirstView;
}

export interface LoadEnvironment {
  readonly crypto: Crypto;
  readonly now: () => number;
}

const round = (ms: number): number => Math.round(ms * 1000) / 1000;

interface OutlineNode {
  readonly meta?: { readonly id?: unknown };
  readonly children?: readonly OutlineNode[];
}

/** What the first screen needs: every section of the outline, the first one's content. */
export function readFirstView(doc: LoroDoc): FirstView {
  const outline = doc.getTree('outline').toJSON() as readonly OutlineNode[];
  const sections: string[] = [];
  const walk = (nodes: readonly OutlineNode[] | undefined): void => {
    for (const node of nodes ?? []) {
      const id = node.meta?.id;
      if (typeof id === 'string' && id.startsWith('sec-')) sections.push(id);
      walk(node.children);
    }
  };
  walk(outline);
  const [firstSection] = sections;
  if (firstSection === undefined) {
    return { sections: 0, firstSection: null, firstSectionChars: 0 };
  }
  const content = [`sketch:${firstSection}`, `prose:${firstSection}`].map(
    (name) => JSON.stringify(doc.getMap(name).toJSON()).length,
  );
  return {
    sections: sections.length,
    firstSection,
    firstSectionChars: content.reduce((sum, chars) => sum + chars, 0),
  };
}

export async function loadProject(
  files: readonly ProjectFile[],
  environment: LoadEnvironment,
): Promise<LoadedProject> {
  const { crypto, now } = environment;
  const start = now();
  const decoded = await Promise.all(
    files.map(async (file) => ({ file, result: await decodeFile(crypto, file.bytes) })),
  );
  const verified = now();

  const skipped: SkippedFile[] = [];
  const snapshots: Uint8Array[] = [];
  const updates: Uint8Array[] = [];
  for (const { file, result } of decoded) {
    if (!result.ok) skipped.push({ path: file.path, reason: result.reason });
    else (result.kind === 'snapshot' ? snapshots : updates).push(result.payload);
  }
  // The largest snapshot stands for "the one covering the most operations"; the rest are imported
  // with the updates, which costs nothing for what the first one already holds.
  snapshots.sort((a, b) => b.length - a.length);
  const [snapshot, ...otherSnapshots] = snapshots;
  const doc = new LoroDoc();
  if (snapshot !== undefined) doc.import(snapshot);
  const imported = now();
  const batch = [...otherSnapshots, ...updates];
  const status = batch.length > 0 ? doc.importBatch(batch) : null;
  const merged = now();
  const view = readFirstView(doc);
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
    pending: status?.pending !== null && status?.pending !== undefined && status.pending.size > 0,
    view,
  };
}
