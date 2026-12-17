// What the Loro and the Yjs measurement of the page crdt-load share (M00-10, M00-10f): the
// project's files in the origin private file system with a manifest beside them, starting the
// CRDT's code, and opening the files several times. Types only from the spike, so that importing
// this module loads neither CRDT.
import type { GenerateSettings, LoadPhases, ProjectFile, SkippedFile } from '@scholion/spike-crdt';
import { type BlockingReport, probeMainThread, type Scheduler } from '../shared/blocking.ts';
import { summarize, type Timing } from '../shared/stats.ts';

export interface CrdtLoadSettings extends Omit<GenerateSettings, 'yjs'> {
  /** How often the project is opened; the first time counts most, as at the app's start. */
  readonly runs: number;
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

/** Loading the CRDT's JavaScript: time, what the browser fetched, how long input had to wait. */
export interface CodeStart extends BlockingReport {
  readonly importMs: number;
  readonly resources: readonly ResourceSize[];
}

export interface LoadRun extends Omit<LoadPhases, 'totalMs'> {
  readonly readMs: number;
  /** Reading included. */
  readonly totalMs: number;
}

export interface OpenSeries {
  readonly runs: readonly LoadRun[];
  readonly total: Timing;
  readonly median: Omit<LoadRun, 'totalMs'>;
}

/**
 * Where the opened files were: in the file system, or in memory because the browser cannot write
 * files there or the stored ones were gone when the page came back from its reload.
 */
export type StorageKind = 'opfs' | 'memory' | 'memory-after-loss';

/** What both measurements need from the page. */
export interface PageEnvironment {
  readonly crypto: Crypto;
  readonly now: () => number;
  readonly schedule: Scheduler;
  /** Sizes of what the page fetched since `startTime` (Resource Timing). */
  readonly resources: (startTime: number) => ResourceSize[];
  /** Chromium's `performance.memory`; null in other engines. */
  readonly jsHeapBytes: () => number | null;
  /**
   * The page's JavaScript memory after the next garbage collection, so without garbage
   * (`performance.measureUserAgentSpecificMemory`: Chromium in a cross-origin isolated page, not
   * its headless shell); null where the browser cannot measure it. Chromium may wait up to 20 s for
   * the collection. WebAssembly memory is not counted: Loro's 78 MB stood beside 11 MB in M00-10f.
   */
  readonly collectedMemoryBytes: () => Promise<number | null>;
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

/** A project opened by either CRDT, with what its loader reports. */
export interface Opened<Doc> {
  readonly doc: Doc;
  readonly phases: LoadPhases;
  readonly skipped: readonly SkippedFile[];
  readonly pending: boolean;
}

export const MANIFEST = 'manifest.json';
export const COMPACTED_RUNS = 3;

export const round = (ms: number): number => Math.round(ms * 1000) / 1000;

export async function sha256Hex(crypto: Crypto, text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Imports the CRDT's code while a probe watches the main thread. */
export async function startCode<Code, Extra>(
  load: () => Promise<Code>,
  then: (code: Code) => Promise<Extra>,
  environment: Pick<PageEnvironment, 'now' | 'schedule' | 'resources'>,
): Promise<{ code: Code; extra: Extra; start: CodeStart }> {
  const { now } = environment;
  const begin = now();
  const probe = probeMainThread(now, environment.schedule);
  let code: Code;
  let importMs: number;
  let extra: Extra;
  try {
    code = await load();
    importMs = round(now() - begin);
    extra = await then(code);
  } catch (error) {
    probe.stop();
    throw error;
  }
  return {
    code,
    extra,
    start: { importMs, ...probe.stop(), resources: environment.resources(begin) },
  };
}

export async function writeFile(
  folder: FileSystemDirectoryHandle,
  name: string,
  data: string | Uint8Array<ArrayBuffer>,
): Promise<void> {
  const writable = await (await folder.getFileHandle(name, { create: true })).createWritable();
  await writable.write(data);
  await writable.close();
}

/** The manifest in `folder` if it was written under `key`, else null. */
export async function readManifest<Manifest extends { readonly key: string }>(
  root: FileSystemDirectoryHandle,
  folderName: string,
  key: string,
): Promise<Manifest | null> {
  try {
    const folder = await root.getDirectoryHandle(folderName);
    const file = await (await folder.getFileHandle(MANIFEST)).getFile();
    // Only this page writes the file, into its own origin; the key holds settings, build and the
    // CRDT, so a file of another build or an unreadable one means: generate again.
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

export async function readStoredFile(
  root: FileSystemDirectoryHandle,
  folderName: string,
  name: string,
): Promise<ProjectFile> {
  const folder = await root.getDirectoryHandle(folderName);
  const file = await (await folder.getFileHandle(name)).getFile();
  return { path: name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

/** Opens the files `runs` times, each from reading them to the first view. */
export async function openRuns<Doc>(
  open: (files: readonly ProjectFile[]) => Promise<Opened<Doc>>,
  release: (doc: Doc) => void,
  read: () => Promise<readonly ProjectFile[]>,
  runs: number,
  environment: Pick<PageEnvironment, 'now' | 'yieldToBrowser'>,
  afterFirst?: (doc: Doc) => Promise<void>,
): Promise<LoadRun[]> {
  const { now } = environment;
  const results: LoadRun[] = [];
  for (let run = 0; run < runs; run++) {
    const begin = now();
    const files = await read();
    const readMs = round(now() - begin);
    const loaded = await open(files);
    if (loaded.skipped.length > 0 || loaded.pending) {
      release(loaded.doc);
      throw new Error(`the project did not open whole: ${JSON.stringify(loaded.skipped)}`);
    }
    results.push({ ...loaded.phases, readMs, totalMs: round(readMs + loaded.phases.totalMs) });
    if (run === 0) await afterFirst?.(loaded.doc);
    release(loaded.doc);
    await environment.yieldToBrowser();
  }
  return results;
}

const medianOf = (runs: readonly LoadRun[], key: keyof LoadRun): number =>
  summarize(runs.map((run) => run[key])).medianMs;

export function openSeries(runs: readonly LoadRun[]): OpenSeries {
  return {
    runs,
    total: summarize(runs.map((run) => run.totalMs)),
    median: {
      readMs: medianOf(runs, 'readMs'),
      verifyMs: medianOf(runs, 'verifyMs'),
      snapshotMs: medianOf(runs, 'snapshotMs'),
      updatesMs: medianOf(runs, 'updatesMs'),
      firstViewMs: medianOf(runs, 'firstViewMs'),
    },
  };
}
