// Entry of the page argon2id/index.html.
import { describeDevice } from '../shared/device.ts';
import { mountLabPage } from '../shared/page.ts';
import { argon2idTable, benchmarkArgon2id, settingsFrom } from './benchmark.ts';
import { deriveInWorker } from './derive.ts';

const container = document.getElementById('lab');
if (container === null) throw new Error('argon2id/index.html has no element #lab');

const now = (): number => performance.now();
mountLabPage({
  container,
  spike: 'argon2id',
  build: __LAB_BUILD__,
  run: (progress) =>
    benchmarkArgon2id(settingsFrom(location.search), { derive: deriveInWorker, progress }),
  table: argon2idTable,
  device: () => describeDevice({ navigator, screen, devicePixelRatio, crossOriginIsolated, now }),
  clock: () => new Date(),
  storage: localStorage,
  clipboard: navigator.clipboard,
});
