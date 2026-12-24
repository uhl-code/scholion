// Entry of the page unlock/index.html.
import { describeDevice } from '../shared/device.ts';
import { mountLabPage } from '../shared/page.ts';
import { startStorageWorker } from './ask.ts';
import { benchmarkUnlock, settingsFrom, unlockTable } from './benchmark.ts';

const container = document.getElementById('lab');
if (container === null) throw new Error('unlock/index.html has no element #lab');

const now = (): number => performance.now();
const ask = startStorageWorker();
mountLabPage({
  container,
  spike: 'unlock',
  build: __LAB_BUILD__,
  run: (progress) => benchmarkUnlock(settingsFrom(location.search), { ask, progress }),
  table: unlockTable,
  device: () => describeDevice({ navigator, screen, devicePixelRatio, crossOriginIsolated, now }),
  clock: () => new Date(),
  storage: localStorage,
  clipboard: navigator.clipboard,
});
