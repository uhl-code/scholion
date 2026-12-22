// Entry of the page segmentation/index.html.
import { describeDevice } from '../shared/device.ts';
import { mountLabPage } from '../shared/page.ts';
import { checkSegmentation, segmentationTable } from './check.ts';

const container = document.getElementById('lab');
if (container === null) throw new Error('segmentation/index.html has no element #lab');

const now = (): number => performance.now();
const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

mountLabPage({
  container,
  spike: 'segmentation',
  build: __LAB_BUILD__,
  run: (progress) => checkSegmentation(100_000, { now, progress, pause }),
  table: segmentationTable,
  device: () => describeDevice({ navigator, screen, devicePixelRatio, crossOriginIsolated, now }),
  clock: () => new Date(),
  storage: localStorage,
  clipboard: navigator.clipboard,
});
