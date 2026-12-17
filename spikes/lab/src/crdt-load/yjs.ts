// Yjs: open the same project of 300 pages (M00-10f, ADR-0003), as the baseline against Loro. The
// page `crdt-load/?crdt=yjs` follows the Loro measurement step by step: the project is generated —
// with Loro, whose mirror writes the Yjs files (M00-10b) — and stored, then the page reloads
// itself and opens the Yjs files in a fresh page that loads Yjs alone, from the entry
// `@scholion/spike-crdt/yjs`, and never Loro. Yjs has no WebAssembly: the whole document lives in
// the JavaScript heap, which only Chromium reports.
import type { DocumentStats, ProjectFile } from '@scholion/spike-crdt';
import type { LoadedYjsProject, YjsStats } from '@scholion/spike-crdt/yjs';
import type { Timing } from '../shared/stats.ts';
import {
  type CodeStart,
  COMPACTED_RUNS,
  type CrdtLoadSettings,
  MANIFEST,
  type OpenSeries,
  openRuns,
  openSeries,
  type PageEnvironment,
  readManifest,
  readStoredFile,
  round,
  sha256Hex,
  startCode,
  type StorageKind,
  writeFile,
} from './stored.ts';

type YjsCode = typeof import('@scholion/spike-crdt/yjs');

export type YjsLoadEnvironment = PageEnvironment;

export interface YjsLoadResults {
  readonly crdt: 'yjs';
  readonly settings: CrdtLoadSettings;
  /** The packages that wrote the files: Yjs, mirroring what Loro generated. */
  readonly versions: { readonly yjs: string; readonly loro: string };
  readonly storage: StorageKind;
  /** Opened in a page that did nothing before: false where the files are opened from memory. */
  readonly freshPage: boolean;
  readonly start: {
    /** Starting Yjs in the page that generated the project; null when this page found it stored. */
    readonly generatingPage: CodeStart | null;
    readonly thisPage: CodeStart;
  };
  readonly project: {
    readonly pages: number;
    readonly document: DocumentStats;
    readonly sessions: number;
    readonly yjs: YjsStats;
    /** Generating with Loro and its mirror. */
    readonly generateMs: number;
    readonly writeMs: number | null;
  };
  readonly open: OpenSeries;
  /** Reading the whole document, as search or export would; after the first run. */
  readonly wholeDocumentMs: number;
  readonly memory: {
    /** Chromium's `performance.memory`, garbage not yet collected included. */
    readonly jsHeapBytes: {
      readonly beforeOpen: number | null;
      readonly afterOpen: number | null;
      readonly afterWholeDocument: number | null;
    };
    /** The page's memory after a garbage collection, with the project open. */
    readonly afterOpenCollected: number | null;
  };
  readonly compacted: {
    readonly bytes: number;
    readonly runs: OpenSeries['runs'];
    readonly total: Timing;
  };
  /** The opened document equals the state the generator's mirror reached. */
  readonly sameState: boolean;
}

/** A folder of its own, so that the Loro and the Yjs project are stored side by side. */
export const YJS_FOLDER = 'crdt-load-yjs';
const COMPACTED = 'compacted.yjs';

interface Manifest {
  readonly key: string;
  readonly versions: YjsLoadResults['versions'];
  readonly project: YjsLoadResults['project'] & { readonly writeMs: number };
  readonly expectedSha256: string;
  readonly generatingPage: CodeStart;
}

interface Source {
  readonly files: () => Promise<readonly ProjectFile[]>;
  readonly compacted: () => Promise<ProjectFile>;
}

async function measureOpening(
  yjs: YjsCode,
  source: Source,
  settings: CrdtLoadSettings,
  expectedSha256: string,
  environment: YjsLoadEnvironment,
): Promise<
  Pick<YjsLoadResults, 'open' | 'wholeDocumentMs' | 'memory' | 'compacted' | 'sameState'>
> {
  const { now } = environment;
  const open = (files: readonly ProjectFile[]): Promise<LoadedYjsProject> =>
    yjs.loadYjsProject(files, environment);
  const release = (doc: LoadedYjsProject['doc']): void => {
    doc.destroy();
  };
  const beforeOpen = environment.jsHeapBytes();
  let first:
    | (Pick<YjsLoadResults, 'wholeDocumentMs' | 'sameState'> & {
        readonly afterOpen: number | null;
        readonly afterOpenCollected: number | null;
        readonly afterWholeDocument: number | null;
      })
    | undefined;

  environment.progress?.('Opening the project…');
  const runs = await openRuns(
    open,
    release,
    source.files,
    settings.runs,
    environment,
    async (doc) => {
      const afterOpen = environment.jsHeapBytes();
      environment.progress?.('Measuring memory after a garbage collection (up to 20 s)…');
      const afterOpenCollected = await environment.collectedMemoryBytes();
      environment.progress?.('Opening the project…');
      const begin = now();
      const shape = yjs.yjsShape(doc);
      const wholeDocumentMs = round(now() - begin);
      const afterWholeDocument = environment.jsHeapBytes();
      const sameState =
        (await sha256Hex(environment.crypto, yjs.canonicalJson(shape))) === expectedSha256;
      first = { afterOpen, afterOpenCollected, afterWholeDocument, wholeDocumentMs, sameState };
    },
  );
  if (first === undefined) throw new Error('no run opened the project');
  const { afterOpen, afterOpenCollected, afterWholeDocument } = first;

  environment.progress?.('Opening the compacted state file…');
  const compacted = await source.compacted();
  const compactedRuns = await openRuns(
    open,
    release,
    () => Promise.resolve([compacted]),
    COMPACTED_RUNS,
    environment,
  );

  return {
    open: openSeries(runs),
    wholeDocumentMs: first.wholeDocumentMs,
    memory: {
      jsHeapBytes: { beforeOpen, afterOpen, afterWholeDocument },
      afterOpenCollected,
    },
    compacted: {
      bytes: compacted.bytes.length,
      runs: compactedRuns,
      total: openSeries(compactedRuns).total,
    },
    sameState: first.sameState,
  };
}

export async function benchmarkYjsLoad(
  settings: CrdtLoadSettings,
  environment: YjsLoadEnvironment,
): Promise<YjsLoadResults> {
  if (settings.runs < 1) throw new RangeError('runs must be positive');
  const { now } = environment;
  environment.progress?.('Starting Yjs…');
  const { code: yjs, start } = await startCode(
    () => import('@scholion/spike-crdt/yjs'),
    () => Promise.resolve(null),
    environment,
  );
  const root = await environment.storage();
  // Without Loro this page cannot know Loro's version; the build names the code that generated.
  const key = JSON.stringify({ settings, build: environment.build, crdt: 'yjs' });
  const stored = root === undefined ? null : await readManifest<Manifest>(root, YJS_FOLDER, key);

  if (root !== undefined && stored !== null) {
    const source: Source = {
      files: () => yjs.readProjectFiles(root, YJS_FOLDER, 'yjs'),
      compacted: () => readStoredFile(root, YJS_FOLDER, COMPACTED),
    };
    return {
      crdt: 'yjs',
      settings,
      versions: stored.versions,
      storage: 'opfs',
      freshPage: true,
      start: { generatingPage: stored.generatingPage, thisPage: start },
      project: stored.project,
      ...(await measureOpening(yjs, source, settings, stored.expectedSha256, environment)),
    };
  }

  environment.progress?.('Starting Loro, which generates the project…');
  const crdt = await import('@scholion/spike-crdt');
  const loro = await crdt.startLoro(now);
  const begin = now();
  const generated = await crdt.generateProject(
    { ...settings, yjs: true },
    {
      crypto: environment.crypto,
      yieldToBrowser: environment.yieldToBrowser,
      ...(environment.progress === undefined ? {} : { progress: environment.progress }),
    },
  );
  const generateMs = round(now() - begin);
  const project = generated.yjs;
  if (project === undefined) throw new Error('the generator wrote no Yjs files');
  const versions = { yjs: project.version, loro: loro.version };
  const stats = {
    pages: generated.stats.pages,
    document: generated.stats.document,
    sessions: generated.stats.sessions,
    yjs: project.stats,
    generateMs,
  };
  const expectedSha256 = await sha256Hex(environment.crypto, project.expectedJson);

  if (root !== undefined && !environment.reloaded) {
    environment.progress?.('Storing the files…');
    const writing = now();
    await crdt.writeProjectFiles(root, YJS_FOLDER, project.files);
    const folder = await root.getDirectoryHandle(YJS_FOLDER);
    await writeFile(folder, COMPACTED, project.compacted.bytes);
    const writeMs = round(now() - writing);
    const manifest: Manifest = {
      key,
      versions,
      project: { ...stats, writeMs },
      expectedSha256,
      generatingPage: start,
    };
    await writeFile(folder, MANIFEST, JSON.stringify(manifest));
    environment.progress?.('Reloading, to open the project in a fresh page without Loro…');
    environment.reload();
    // The page goes away; the reloaded one reports.
    return new Promise<never>(() => undefined);
  }

  // Without a writable file system, or with the stored files gone: open them from memory here,
  // in a page that has Loro loaded and generated.
  const { files, compacted } = project;
  return {
    crdt: 'yjs',
    settings,
    versions,
    storage: root === undefined ? 'memory' : 'memory-after-loss',
    freshPage: false,
    start: { generatingPage: null, thisPage: start },
    project: { ...stats, writeMs: null },
    ...(await measureOpening(
      yjs,
      { files: () => Promise.resolve(files), compacted: () => Promise.resolve(compacted) },
      settings,
      expectedSha256,
      environment,
    )),
  };
}
