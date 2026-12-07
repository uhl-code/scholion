// Entry of the page crdt-load/index.html.
import { messageScheduler } from '../shared/blocking.ts';
import { describeDevice } from '../shared/device.ts';
import { mountLabPage } from '../shared/page.ts';
import { benchmarkCrdtLoad, type ResourceSize, settingsFrom } from './benchmark.ts';
import { noteResume, takeResume } from './resume.ts';
import { crdtLoadTable } from './table.ts';

const container = document.getElementById('lab');
if (container === null) throw new Error('crdt-load/index.html has no element #lab');

const resume = takeResume(sessionStorage, location.search);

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

async function storage(): Promise<FileSystemDirectoryHandle | undefined> {
  const { canWriteFiles } = await import('@scholion/spike-crdt');
  if (!canWriteFiles()) return undefined;
  try {
    return await navigator.storage.getDirectory();
  } catch {
    return undefined;
  }
}

mountLabPage({
  container,
  spike: 'crdt-load',
  build: __LAB_BUILD__,
  run: (progress) =>
    benchmarkCrdtLoad(settingsFrom(location.search), {
      crypto,
      now,
      schedule: messageScheduler(),
      resources,
      jsHeapBytes,
      storage,
      reload: () => {
        noteResume(sessionStorage, location.search);
        location.reload();
      },
      reloaded: resume,
      yieldToBrowser: () =>
        new Promise((resolve) => {
          setTimeout(resolve, 0);
        }),
      build: __LAB_BUILD__,
      progress,
    }),
  table: crdtLoadTable,
  device: () => describeDevice({ navigator, screen, devicePixelRatio, crossOriginIsolated, now }),
  clock: () => new Date(),
  storage: localStorage,
  clipboard: navigator.clipboard,
  autoRun: resume,
});
