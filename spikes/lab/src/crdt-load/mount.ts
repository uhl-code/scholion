// The page crdt-load as its entry mounts it: Loro, or Yjs with `?crdt=yjs` (M00-10f), each with
// the page's clock, storage and reload. Separate from main.ts, so that the browser test can mount
// the same page in a frame of its own.
import { messageScheduler } from '../shared/blocking.ts';
import { describeDevice } from '../shared/device.ts';
import { mountLabPage } from '../shared/page.ts';
import { benchmarkCrdtLoad, settingsFrom } from './benchmark.ts';
import { noteResume, takeResume } from './resume.ts';
import type { PageEnvironment, ResourceSize } from './stored.ts';
import { crdtLoadTable, yjsLoadTable } from './table.ts';
import { benchmarkYjsLoad } from './yjs.ts';

export type Crdt = 'loro' | 'yjs';

export const crdtFrom = (search: string): Crdt =>
  new URLSearchParams(search).get('crdt') === 'yjs' ? 'yjs' : 'loro';

/** The heading and title of the page for Yjs; the HTML carries Loro's. */
export const YJS_HEADING = 'Yjs: open a 300-page project';

const now = (): number => performance.now();

function resources(startTime: number): ResourceSize[] {
  return performance
    .getEntriesByType('resource')
    .filter(
      (entry): entry is PerformanceResourceTiming =>
        entry instanceof PerformanceResourceTiming && entry.startTime >= startTime,
    )
    .map((entry) => ({
      name: new URL(entry.name).pathname.split('/').pop() ?? entry.name,
      transferBytes: entry.transferSize,
      encodedBytes: entry.encodedBodySize,
      decodedBytes: entry.decodedBodySize,
    }));
}

/** Chromium's non-standard `performance.memory`; other engines do not report the JS heap. */
function jsHeapBytes(): number | null {
  const memory = (performance as { memory?: { usedJSHeapSize?: unknown } }).memory;
  return typeof memory?.usedJSHeapSize === 'number' ? memory.usedJSHeapSize : null;
}

type MeasureMemory = () => Promise<{ readonly bytes: number }>;

/** Chromium's `measureUserAgentSpecificMemory`, which answers after the next garbage collection. */
async function collectedMemoryBytes(): Promise<number | null> {
  const measure = (performance as { measureUserAgentSpecificMemory?: MeasureMemory })
    .measureUserAgentSpecificMemory;
  if (typeof measure !== 'function' || !crossOriginIsolated) return null;
  try {
    return (await measure.call(performance)).bytes;
  } catch {
    // Refused, for example in a frame of another origin: as in a browser without the API.
    return null;
  }
}

/** The page's file system, asked through the chosen CRDT's entry only, so Yjs never loads Loro. */
async function storage(crdt: Crdt): Promise<FileSystemDirectoryHandle | undefined> {
  const { canWriteFiles } =
    crdt === 'yjs'
      ? await import('@scholion/spike-crdt/yjs')
      : await import('@scholion/spike-crdt');
  if (!canWriteFiles()) return undefined;
  try {
    return await navigator.storage.getDirectory();
  } catch {
    return undefined;
  }
}

export interface CrdtLoadPage {
  readonly container: HTMLElement;
  /** The page's `location.search`: `crdt`, `pages`. */
  readonly search: string;
  readonly build: string;
}

export function mountCrdtLoad({ container, search, build }: CrdtLoadPage): void {
  const resume = takeResume(sessionStorage, search);
  const crdt = crdtFrom(search);
  const environment = (progress: (note: string) => void): PageEnvironment => ({
    crypto,
    now,
    schedule: messageScheduler(),
    resources,
    jsHeapBytes,
    storage: () => storage(crdt),
    reload: () => {
      noteResume(sessionStorage, search);
      location.reload();
    },
    reloaded: resume,
    yieldToBrowser: () =>
      new Promise((resolve) => {
        setTimeout(resolve, 0);
      }),
    build,
    progress,
    collectedMemoryBytes,
  });
  const frame = {
    container,
    build,
    device: () => describeDevice({ navigator, screen, devicePixelRatio, crossOriginIsolated, now }),
    clock: () => new Date(),
    storage: localStorage,
    clipboard: navigator.clipboard,
    autoRun: resume,
  };
  const settings = settingsFrom(search);

  if (crdt === 'yjs') {
    const doc = container.ownerDocument;
    const heading = doc.querySelector('h1');
    if (heading !== null) heading.textContent = YJS_HEADING;
    doc.title = `${YJS_HEADING} · Spike lab`;
    mountLabPage({
      ...frame,
      spike: 'crdt-load-yjs',
      run: (progress) => benchmarkYjsLoad(settings, environment(progress)),
      table: yjsLoadTable,
    });
    return;
  }
  mountLabPage({
    ...frame,
    spike: 'crdt-load',
    run: (progress) => benchmarkCrdtLoad(settings, environment(progress)),
    table: crdtLoadTable,
  });
}
