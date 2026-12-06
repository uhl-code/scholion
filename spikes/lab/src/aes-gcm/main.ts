// Entry of the page aes-gcm/index.html.
import { describeDevice } from '../shared/device.ts';
import { mountLabPage } from '../shared/page.ts';
import { AES_GCM_DEFAULTS, aesGcmTable, benchmarkAesGcm } from './benchmark.ts';

const container = document.getElementById('lab');
if (container === null) throw new Error('aes-gcm/index.html has no element #lab');

const now = (): number => performance.now();

mountLabPage({
  container,
  spike: 'aes-gcm',
  build: __LAB_BUILD__,
  run: (progress) => benchmarkAesGcm(AES_GCM_DEFAULTS, { crypto, now, progress }),
  table: aesGcmTable,
  device: () => describeDevice({ navigator, screen, devicePixelRatio, crossOriginIsolated, now }),
  clock: () => new Date(),
  storage: localStorage,
  clipboard: navigator.clipboard,
});
