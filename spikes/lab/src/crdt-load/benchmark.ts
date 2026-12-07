// Loro: open a project of 300 pages (M00-10, ADR-0003). The spike's code loads on Run, so that
// starting Loro is measured: time, bytes transferred and the longest block of the main thread.
// The project is generated and stored in the origin private file system, then the page reloads
// itself and measures opening it, as the app opens the last project at start: generating leaves
// WebAssembly memory behind that never shrinks, and warm code that the app would not have.
import type {
  GenerateSettings,
  LoadPhases,
  LoroStartup,
  ProjectFile,
  ProjectStats,
} from '@scholion/spike-crdt';
import { type BlockingReport, probeMainThread, type Scheduler } from '../shared/blocking.ts';
import { summarize, type Timing } from '../shared/stats.ts';

type Crdt = typeof import('@scholion/spike-crdt');

export interface CrdtLoadSettings extends GenerateSettings {
  /** How often the project is opened; the first time counts most, as at the app's start. */
  readonly runs: number;
}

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

export interface ResourceSize {
  /** File name without its folder. */
  readonly name: string;
  /** 0 when the browser's cache answered without asking the server. */
  readonly transferBytes: number;
  /** As sent, compressed. */
  readonly encodedBytes: number;
  readonly decodedBytes: number;
}

export interface StartMeasure extends BlockingReport {
  /** Loading the spike's JavaScript. */
  readonly importMs: number;
  readonly loro: LoroStartup;
  /** What the browser fetched for it. */
  readonly resources: readonly ResourceSize[];
}

export interface LoadRun extends Omit<LoadPhases, 'totalMs'> {
  readonly readMs: number;
  /** Reading included. */
  readonly totalMs: number;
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
  /**
   * Where the opened files were: in the file system, or in memory because the browser cannot
   * write files there or the stored ones were gone when the page came back from its reload.
   */
  readonly storage: 'opfs' | 'memory' | 'memory-after-loss';
  /** Opened in a page that did nothing before: false where the files are opened from memory. */
  readonly freshPage: boolean;
  readonly start: {
    /** The page that generated the project; null when this page found it stored. */
    readonly generatingPage: StartMeasure | null;
    readonly thisPage: StartMeasure;
  };
  readonly project: ProjectStats & { readonly generateMs: number; readonly writeMs: number | null };
  readonly open: {
    readonly runs: readonly LoadRun[];
    readonly total: Timing;
    readonly median: Omit<LoadRun, 'totalMs'>;
  };
  /** Decoding the whole document, as search or export would; after the first run. */
  readonly wholeDocumentMs: number;
  readonly memory: { readonly afterOpen: MemorySample; readonly afterWholeDocument: MemorySample };
  readonly compacted: {
    readonly bytes: number;
    readonly runs: readonly LoadRun[];
    readonly total: Timing;
  };
  /** The opened document equals the state the generator reached. */
  readonly sameState: boolean;
}

export interface CrdtLoadEnvironment {
  readonly crypto: Crypto;
  readonly now: () => number;
  readonly schedule: Scheduler;
  /** Sizes of what the page fetched since `startTime` (Resource Timing). */
  readonly resources: (startTime: number) => ResourceSize[];
  readonly jsHeapBytes: () => number | null;
  /** The origin private file system where the browser can write files there, else undefined. */
  readonly storage: () => Promise<FileSystemDirectoryHandle | undefined>;
  /** Reloads the page, which then runs again and finds the project stored. */
  readonly reload: () => void;
  /**
   * This page is the reload after storing the project. It never stores and reloads again, so
   * that storage the browser does not keep cannot make the page generate and reload forever.
   */
  readonly reloaded: boolean;
  readonly yieldToBrowser: () => Promise<void>;
  readonly build: string;
  readonly progress?: (note: string) => void;
}

const FOLDER = 'crdt-load';
const MANIFEST = 'manifest.json';
const COMPACTED = 'compacted.loro';
const COMPACTED_RUNS = 3;

interface Manifest {
  readonly key: string;
  readonly stats: ProjectStats;
  readonly generateMs: number;
  readonly writeMs: number;
  readonly expectedSha256: string;
  readonly generatingPage: StartMeasure;
}

const round = (ms: number): number => Math.round(ms * 1000) / 1000;

async function sha256Hex(crypto: Crypto, text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function startCrdt(
  environment: CrdtLoadEnvironment,
): Promise<{ crdt: Crdt; measure: StartMeasure }> {
  const { now } = environment;
  const begin = now();
  const probe = probeMainThread(now, environment.schedule);
  let crdt: Crdt;
  let importMs: number;
  let loro: LoroStartup;
  try {
    crdt = await import('@scholion/spike-crdt');
    importMs = round(now() - begin);
    loro = await crdt.startLoro(now);
  } catch (error) {
    probe.stop();
    throw error;
  }
  return {
    crdt,
    measure: { importMs, loro, ...probe.stop(), resources: environment.resources(begin) },
  };
}

async function writeFile(
  folder: FileSystemDirectoryHandle,
  name: string,
  data: string | Uint8Array<ArrayBuffer>,
): Promise<void> {
  const writable = await (await folder.getFileHandle(name, { create: true })).createWritable();
  await writable.write(data);
  await writable.close();
}

async function readManifest(
  root: FileSystemDirectoryHandle,
  key: string,
): Promise<Manifest | null> {
  try {
    const folder = await root.getDirectoryHandle(FOLDER);
    const file = await (await folder.getFileHandle(MANIFEST)).getFile();
    // Only this page writes the file, into its own origin; the key holds settings, build and
    // Loro's version, so a file of another build or an unreadable one means: generate again.
    const manifest: unknown = JSON.parse(await file.text());
    return typeof manifest === 'object' &&
      manifest !== null &&
      'key' in manifest &&
      manifest.key === key
      ? (manifest as Manifest)
      : null;
  } catch {
    return null;
  }
}

async function readCompacted(root: FileSystemDirectoryHandle): Promise<ProjectFile> {
  const folder = await root.getDirectoryHandle(FOLDER);
  const file = await (await folder.getFileHandle(COMPACTED)).getFile();
  return { path: COMPACTED, bytes: new Uint8Array(await file.arrayBuffer()) };
}

interface Source {
  readonly files: () => Promise<readonly ProjectFile[]>;
  readonly compacted: () => Promise<ProjectFile>;
}

async function openRuns(
  crdt: Crdt,
  read: () => Promise<readonly ProjectFile[]>,
  runs: number,
  environment: CrdtLoadEnvironment,
  afterFirst?: (doc: Awaited<ReturnType<Crdt['loadProject']>>['doc']) => Promise<void>,
): Promise<LoadRun[]> {
  const { now } = environment;
  const results: LoadRun[] = [];
  for (let run = 0; run < runs; run++) {
    const begin = now();
    const files = await read();
    const readMs = round(now() - begin);
    const loaded = await crdt.loadProject(files, environment);
    if (loaded.skipped.length > 0 || loaded.pending) {
      throw new Error(`the project did not open whole: ${JSON.stringify(loaded.skipped)}`);
    }
    results.push({ ...loaded.phases, readMs, totalMs: round(readMs + loaded.phases.totalMs) });
    if (run === 0) await afterFirst?.(loaded.doc);
    loaded.doc.free();
    await environment.yieldToBrowser();
  }
  return results;
}

const medianOf = (runs: readonly LoadRun[], key: keyof LoadRun): number =>
  summarize(runs.map((run) => run[key])).medianMs;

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
  let wholeDocumentMs = 0;
  let sameState = false;
  let afterOpen: MemorySample | undefined;
  let afterWholeDocument: MemorySample | undefined;

  environment.progress?.('Opening the project…');
  const runs = await openRuns(crdt, source.files, settings.runs, environment, async (doc) => {
    afterOpen = sample(doc.memoryStats().totalBytes);
    const begin = now();
    const json: unknown = doc.toJSON();
    wholeDocumentMs = round(now() - begin);
    afterWholeDocument = sample(doc.memoryStats().totalBytes);
    sameState = (await sha256Hex(environment.crypto, crdt.canonicalJson(json))) === expectedSha256;
  });
  if (afterOpen === undefined || afterWholeDocument === undefined) {
    throw new Error('no run opened the project');
  }

  environment.progress?.('Opening the compacted snapshot…');
  const compacted = await source.compacted();
  const compactedRuns = await openRuns(
    crdt,
    () => Promise.resolve([compacted]),
    COMPACTED_RUNS,
    environment,
  );

  return {
    open: {
      runs,
      total: summarize(runs.map((run) => run.totalMs)),
      median: {
        readMs: medianOf(runs, 'readMs'),
        verifyMs: medianOf(runs, 'verifyMs'),
        snapshotMs: medianOf(runs, 'snapshotMs'),
        updatesMs: medianOf(runs, 'updatesMs'),
        firstViewMs: medianOf(runs, 'firstViewMs'),
      },
    },
    wholeDocumentMs,
    memory: { afterOpen, afterWholeDocument },
    compacted: {
      bytes: compacted.bytes.length,
      runs: compactedRuns,
      total: summarize(compactedRuns.map((run) => run.totalMs)),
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
  const stored = root === undefined ? null : await readManifest(root, key);

  if (root !== undefined && stored !== null) {
    const source: Source = {
      files: () => crdt.readProjectFiles(root, FOLDER),
      compacted: () => readCompacted(root),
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
