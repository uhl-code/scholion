// What of starting Loro blocks the main thread: its JavaScript or its WebAssembly. The page for
// opening a project (M00-10) saw 42 ms on the iPad and could not tell which. Each step has a probe
// of its own; the WebAssembly is compiled while it streams in, as the app does (spikes/crdt/src/loro.ts).
// Nothing on the page may import Loro before this has run.
import wasmUrl from 'loro-crdt/web/loro_wasm_bg.wasm?url';
import { probeMainThread, type Scheduler } from '../shared/blocking.ts';

export interface StartStep {
  readonly ms: number;
  /** The longest time the page could not react to input meanwhile. */
  readonly longestBlockMs: number;
}

export interface LoroStart {
  /** Loro's JavaScript: loaded, parsed and run. */
  readonly module: StartStep;
  /** Its WebAssembly: loaded and compiled. */
  readonly compile: StartStep;
  readonly instantiate: StartStep;
  /** Bytes of the WebAssembly that came over the network: next to none on a second visit. */
  readonly wasmTransferred: number | null;
}

export interface StartEnvironment {
  readonly now: () => number;
  readonly schedule: Scheduler;
}

const round = (ms: number): number => Math.round(ms * 10) / 10;

async function measured<T>(
  { now, schedule }: StartEnvironment,
  work: () => Promise<T>,
): Promise<{ value: T; step: StartStep }> {
  const start = now();
  const probe = probeMainThread(now, schedule);
  try {
    const value = await work();
    const ms = round(now() - start);
    return { value, step: { ms, longestBlockMs: round(probe.stop().longestBlockMs) } };
  } catch (error) {
    probe.stop();
    throw error;
  }
}

function transferred(url: string): number | null {
  const entry = performance.getEntriesByName(new URL(url, location.href).href, 'resource').at(-1);
  return entry instanceof PerformanceResourceTiming ? entry.transferSize : null;
}

async function start(environment: StartEnvironment): Promise<LoroStart> {
  const code = await measured(environment, async () => {
    const [glue] = await Promise.all([
      import('loro-crdt/web/loro_wasm.js'),
      import('loro-crdt/web'),
    ]);
    return glue.default;
  });
  const wasm = await measured(environment, () => WebAssembly.compileStreaming(fetch(wasmUrl)));
  const ready = await measured(environment, () => code.value({ module_or_path: wasm.value }));
  return {
    module: code.step,
    compile: wasm.step,
    instantiate: ready.step,
    wasmTransferred: transferred(wasmUrl),
  };
}

let started: Promise<LoroStart> | undefined;

/** Starts Loro once per page; a second run reports the same numbers. */
export function startLoroMeasured(environment: StartEnvironment): Promise<LoroStart> {
  started ??= start(environment);
  return started;
}
