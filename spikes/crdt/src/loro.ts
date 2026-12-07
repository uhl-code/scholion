// Starts Loro as the app will (docs/tech/architecture.md#instant-start): the `loro-crdt/web` build,
// its WebAssembly compiled while it streams in, off the main thread where the engine can. Never
// the package's default browser entry: in loro-crdt 1.20.0 (browser/loro_wasm.js) it fetches the
// WebAssembly with a synchronous XMLHttpRequest and compiles it with `new WebAssembly.Module`,
// both blocking the main thread for as long as they take.
import { globalMemoryStats, LORO_VERSION } from 'loro-crdt/web';
// The web build's index re-exports the initialiser, but its typings leave it out; the module that
// defines it declares it.
import init from 'loro-crdt/web/loro_wasm.js';
import wasmUrl from 'loro-crdt/web/loro_wasm_bg.wasm?url';

export interface LoroStartup {
  readonly version: string;
  /** Path of the WebAssembly file, as the build named it. */
  readonly url: string;
  readonly contentType: string | null;
  /** Compiled while streaming in, which needs the server to send `application/wasm`. */
  readonly streaming: boolean;
  /** Until the response's headers arrived. */
  readonly responseMs: number;
  /** Download and compilation, which overlap when streaming. */
  readonly compileMs: number;
  readonly instantiateMs: number;
  readonly totalMs: number;
}

let started: Promise<LoroStartup> | undefined;

async function start(now: () => number): Promise<LoroStartup> {
  const begin = now();
  const response = await fetch(wasmUrl);
  if (!response.ok) throw new Error(`Loro's WebAssembly answered HTTP ${String(response.status)}`);
  const responded = now();
  const contentType = response.headers.get('content-type');
  const streaming = contentType?.split(';')[0]?.trim().toLowerCase() === 'application/wasm';
  const module = streaming
    ? await WebAssembly.compileStreaming(response)
    : await WebAssembly.compile(await response.arrayBuffer());
  const compiled = now();
  await init({ module_or_path: module });
  const ready = now();
  const round = (ms: number): number => Math.round(ms * 1000) / 1000;
  return {
    version: LORO_VERSION(),
    url: new URL(wasmUrl, location.href).pathname,
    contentType,
    streaming,
    responseMs: round(responded - begin),
    compileMs: round(compiled - responded),
    instantiateMs: round(ready - compiled),
    totalMs: round(ready - begin),
  };
}

/** Loads Loro's WebAssembly once per page; later calls return the first start's numbers. */
export function startLoro(now: () => number): Promise<LoroStartup> {
  started ??= start(now).catch((error: unknown) => {
    started = undefined;
    throw error;
  });
  return started;
}

export interface MemoryUse {
  /** The WebAssembly memory of every Loro document: it grows, and never shrinks. */
  readonly wasmLinearBytes: number;
  /** What Loro has allocated in it now, and at most so far. */
  readonly allocatedBytes: number;
  readonly peakAllocatedBytes: number;
  /** Loro's estimate for the documents alive now. */
  readonly documentsBytes: number;
  readonly liveDocuments: number;
}

export function loroMemory(): MemoryUse {
  const stats = globalMemoryStats();
  return {
    wasmLinearBytes: stats.wasmLinearMemoryBytes,
    allocatedBytes: stats.allocatedHeapBytes,
    peakAllocatedBytes: stats.peakAllocatedHeapBytes,
    documentsBytes: stats.docsEstimatedBytes,
    liveDocuments: stats.liveDocCount,
  };
}
