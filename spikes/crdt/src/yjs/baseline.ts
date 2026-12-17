// The generator's side of the Yjs baseline (M00-10b): the mirrors of both devices become the Yjs
// files of the project — the state file at the fork, then one update file for each Loro update
// file — merged and compacted as for Loro. generate.ts imports this module only when asked, so
// that the Loro lab page loads no Yjs.
import * as Y from 'yjs';
// The version the lab reports. Only this module reads it, which the page that opens the files
// never loads, so that the manifest of a package costs that page nothing to fetch.
import yjsPackage from 'yjs/package.json' with { type: 'json' };
import { encodeFile, type ProjectFile } from '../files.ts';
import { canonicalJson } from '../json.ts';
import type { YjsMirror } from './mirror.ts';
import { yjsShape } from './shape.ts';

export { YjsMirror } from './mirror.ts';

export interface YjsStats {
  /** The state file at the fork, encoded as y-indexeddb and y-websocket do (update format 1). */
  readonly stateBytes: number;
  /** The same state in update format 2, more compact. */
  readonly stateBytesV2: number;
  readonly updateFiles: number;
  readonly updateBytes: number;
  readonly largestUpdateBytes: number;
  /** One state file of the merged document. */
  readonly compactedBytes: number;
  readonly compactedBytesV2: number;
  /** Yjs snapshots in the snapshot records; each carries the document's whole delete set. */
  readonly versionBytes: number;
  readonly clients: number;
  /** Items and garbage-collected ranges in Yjs's store: what loading has to integrate. */
  readonly structs: number;
}

export interface YjsProject {
  /** Of the Yjs package that wrote the files. */
  readonly version: string;
  /** The state file first, then the update files in the order they were written. */
  readonly files: readonly ProjectFile[];
  readonly compacted: ProjectFile;
  /** `canonicalJson(yjsShape(…))` of the merged document. */
  readonly expectedJson: string;
  readonly stats: YjsStats;
}

export interface YjsFiles {
  readonly a: YjsMirror;
  readonly b: YjsMirror;
  /** `a.state()` at the fork. */
  readonly state: { readonly path: string; readonly payload: Uint8Array };
  readonly updates: readonly { readonly path: string; readonly payload: Uint8Array }[];
  readonly compactedPath: string;
}

function versionBytes(doc: Y.Doc): number {
  let bytes = 0;
  for (const record of doc.getMap('snapshots').values()) {
    const frontiers: unknown =
      record !== null && typeof record === 'object' && 'frontiers' in record
        ? record.frontiers
        : undefined;
    if (frontiers instanceof Uint8Array) bytes += frontiers.length;
  }
  return bytes;
}

/** Merges both devices, encodes the files and stops the mirrors. */
export async function yjsProject(crypto: Crypto, files: YjsFiles): Promise<YjsProject> {
  const merged = new Y.Doc({ gc: false });
  Y.applyUpdate(merged, Y.encodeStateAsUpdate(files.a.doc));
  Y.applyUpdate(merged, Y.encodeStateAsUpdate(files.b.doc));
  files.a.stop();
  files.b.stop();
  const compacted = Y.encodeStateAsUpdate(merged);
  const sizes = files.updates.map(({ payload }) => payload.length);
  let structs = 0;
  for (const list of merged.store.clients.values()) structs += list.length;
  const stats: YjsStats = {
    stateBytes: files.state.payload.length,
    stateBytesV2: Y.convertUpdateFormatV1ToV2(files.state.payload).length,
    updateFiles: files.updates.length,
    updateBytes: sizes.reduce((sum, size) => sum + size, 0),
    largestUpdateBytes: Math.max(0, ...sizes),
    compactedBytes: compacted.length,
    compactedBytesV2: Y.encodeStateAsUpdateV2(merged).length,
    versionBytes: versionBytes(merged),
    clients: merged.store.clients.size,
    structs,
  };
  const encoded: ProjectFile[] = [
    { path: files.state.path, bytes: await encodeFile(crypto, 'snapshot', files.state.payload) },
  ];
  for (const { path, payload } of files.updates) {
    encoded.push({ path, bytes: await encodeFile(crypto, 'update', payload) });
  }
  const result: YjsProject = {
    version: yjsPackage.version,
    files: encoded,
    compacted: {
      path: files.compactedPath,
      bytes: await encodeFile(crypto, 'snapshot', compacted),
    },
    expectedJson: canonicalJson(yjsShape(merged)),
    stats,
  };
  merged.destroy();
  return result;
}
