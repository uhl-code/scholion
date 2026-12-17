// Loro: open a project of 300 pages (M00-10, ADR-0003). The spike's code loads on Run, so that
// starting Loro is measured: time, bytes transferred and the longest block of the main thread.
// The project is generated and stored in the origin private file system, then the page reloads
// itself and measures opening it, as the app opens the last project at start: generating leaves
// WebAssembly memory behind that never shrinks, and warm code that the app would not have.
import type { LoroStartup, ProjectFile, ProjectStats } from '@scholion/spike-crdt';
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
import type { Timing } from '../shared/stats.ts';

export type { CrdtLoadSettings, LoadRun, ResourceSize } from './stored.ts';

type Crdt = typeof import('@scholion/spike-crdt');

export const CRDT_LOAD_DEFAULTS: CrdtLoadSettings = {
  pages: 300,
  updateFiles: 500,
  seed: 20261207,
  runs: 5,
};

/** `?pages=100` measures the budget for 100 pages (quality.md); 10 is for quick tries. */
export const PAGE_CHOICES: readonly number[] = [10, 100, 300];

export function settingsFrom(search: string): CrdtLoadSettings {
  const pages = Number(new URLSearchParams(search).get('pages'));
  return PAGE_CHOICES.includes(pages) ? { ...CRDT_LOAD_DEFAULTS, pages } : CRDT_LOAD_DEFAULTS;
}

export interface StartMeasure extends CodeStart {
  readonly loro: LoroStartup;
}

export interface MemorySample {
  /** Loro's estimate for the open document. */
  readonly documentBytes: number;
  /** All WebAssembly memory of the page, which only grows. */
  readonly wasmLinearBytes: number;
  /** Chromium only. */
  readonly jsHeapBytes: number | null;
}

export interface CrdtLoadResults {
  readonly settings: CrdtLoadSettings;
  readonly storage: StorageKind;
  /** Opened in a page that did nothing before: false where the files are opened from memory. */
  readonly freshPage: boolean;
  readonly start: {
    /** The page that generated the project; null when this page found it stored. */
    readonly generatingPage: StartMeasure | null;
    readonly thisPage: StartMeasure;
  };
  readonly project: ProjectStats & { readonly generateMs: number; readonly writeMs: number | null };
  readonly open: OpenSeries;
  /** Decoding the whole document, as search or export would; after the first run. */
  readonly wholeDocumentMs: number;
  readonly memory: {
    readonly afterOpen: MemorySample;
    readonly afterWholeDocument: MemorySample;
    /** The page's memory after a garbage collection, with the project open. */
    readonly afterOpenCollected: number | null;
  };
  readonly compacted: {
    readonly bytes: number;
    readonly runs: OpenSeries['runs'];
    readonly total: Timing;
  };
  /** The opened document equals the state the generator reached. */
  readonly sameState: boolean;
}

export type CrdtLoadEnvironment = PageEnvironment;

const FOLDER = 'crdt-load';
const COMPACTED = 'compacted.loro';

interface Manifest {
  readonly key: string;
  readonly stats: ProjectStats;
  readonly generateMs: number;
  readonly writeMs: number;
  readonly expectedSha256: string;
  readonly generatingPage: StartMeasure;
}

async function startCrdt(
  environment: CrdtLoadEnvironment,
): Promise<{ crdt: Crdt; measure: StartMeasure }> {
  const { code, extra, start } = await startCode(
    () => import('@scholion/spike-crdt'),
    (crdt) => crdt.startLoro(environment.now),
    environment,
  );
  return { crdt: code, measure: { ...start, loro: extra } };
}

interface Source {
  readonly files: () => Promise<readonly ProjectFile[]>;
  readonly compacted: () => Promise<ProjectFile>;
}

async function measureOpening(
  crdt: Crdt,
  source: Source,
  settings: CrdtLoadSettings,
  expectedSha256: string,
  environment: CrdtLoadEnvironment,
): Promise<
  Pick<CrdtLoadResults, 'open' | 'wholeDocumentMs' | 'memory' | 'compacted' | 'sameState'>
> {
  const { now } = environment;
  const sample = (documentBytes: number): MemorySample => ({
    documentBytes,
    wasmLinearBytes: crdt.loroMemory().wasmLinearBytes,
    jsHeapBytes: environment.jsHeapBytes(),
  });
  const open = (files: readonly ProjectFile[]): ReturnType<Crdt['loadProject']> =>
    crdt.loadProject(files, environment);
  const release = (doc: Awaited<ReturnType<Crdt['loadProject']>>['doc']): void => {
    doc.free();
  };
  let wholeDocumentMs = 0;
  let sameState = false;
  let afterOpen: MemorySample | undefined;
  let afterWholeDocument: MemorySample | undefined;
  let afterOpenCollected: number | null = null;

  environment.progress?.('Opening the project…');
  const runs = await openRuns(
    open,
    release,
    source.files,
    settings.runs,
    environment,
    async (doc) => {
      afterOpen = sample(doc.memoryStats().totalBytes);
      environment.progress?.('Measuring memory after a garbage collection (up to 20 s)…');
      afterOpenCollected = await environment.collectedMemoryBytes();
      environment.progress?.('Opening the project…');
      const begin = now();
      const json: unknown = doc.toJSON();
      wholeDocumentMs = round(now() - begin);
      afterWholeDocument = sample(doc.memoryStats().totalBytes);
      sameState =
        (await sha256Hex(environment.crypto, crdt.canonicalJson(json))) === expectedSha256;
    },
  );
  if (afterOpen === undefined || afterWholeDocument === undefined) {
    throw new Error('no run opened the project');
  }

  environment.progress?.('Opening the compacted snapshot…');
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
    wholeDocumentMs,
    memory: { afterOpen, afterWholeDocument, afterOpenCollected },
    compacted: {
      bytes: compacted.bytes.length,
      runs: compactedRuns,
      total: openSeries(compactedRuns).total,
    },
    sameState,
  };
}

export async function benchmarkCrdtLoad(
  settings: CrdtLoadSettings,
  environment: CrdtLoadEnvironment,
): Promise<CrdtLoadResults> {
  if (settings.runs < 1) throw new RangeError('runs must be positive');
  const { now } = environment;
  environment.progress?.('Starting Loro…');
  const { crdt, measure } = await startCrdt(environment);
  const root = await environment.storage();
  const key = JSON.stringify({ settings, build: environment.build, loro: measure.loro.version });
  const stored = root === undefined ? null : await readManifest<Manifest>(root, FOLDER, key);

  if (root !== undefined && stored !== null) {
    const source: Source = {
      files: () => crdt.readProjectFiles(root, FOLDER),
      compacted: () => readStoredFile(root, FOLDER, COMPACTED),
    };
    return {
      settings,
      storage: 'opfs',
      freshPage: true,
      start: { generatingPage: stored.generatingPage, thisPage: measure },
      project: { ...stored.stats, generateMs: stored.generateMs, writeMs: stored.writeMs },
      ...(await measureOpening(crdt, source, settings, stored.expectedSha256, environment)),
    };
  }

  const begin = now();
  const project = await crdt.generateProject(settings, {
    crypto: environment.crypto,
    yieldToBrowser: environment.yieldToBrowser,
    ...(environment.progress === undefined ? {} : { progress: environment.progress }),
  });
  const generateMs = round(now() - begin);
  const expectedSha256 = await sha256Hex(environment.crypto, project.expectedJson);

  if (root !== undefined && !environment.reloaded) {
    environment.progress?.('Storing the files…');
    const writing = now();
    await crdt.writeProjectFiles(root, FOLDER, project.files);
    const folder = await root.getDirectoryHandle(FOLDER);
    await writeFile(folder, COMPACTED, project.compacted.bytes);
    const writeMs = round(now() - writing);
    const manifest: Manifest = {
      key,
      stats: project.stats,
      generateMs,
      writeMs,
      expectedSha256,
      generatingPage: measure,
    };
    await writeFile(folder, MANIFEST, JSON.stringify(manifest));
    environment.progress?.('Reloading, to open the project in a fresh page…');
    environment.reload();
    // The page goes away; the reloaded one reports.
    return new Promise<never>(() => undefined);
  }

  // Without a writable file system, or with the stored files gone: open them from memory here.
  const { files, compacted } = project;
  return {
    settings,
    storage: root === undefined ? 'memory' : 'memory-after-loss',
    freshPage: false,
    start: { generatingPage: null, thisPage: measure },
    project: { ...project.stats, generateMs, writeMs: null },
    ...(await measureOpening(
      crdt,
      { files: () => Promise.resolve(files), compacted: () => Promise.resolve(compacted) },
      settings,
      expectedSha256,
      environment,
    )),
  };
}
