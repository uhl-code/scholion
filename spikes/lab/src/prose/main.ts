// Entry of the page prose/index.html.
import '@scholion/spike-editor/prose.css';
import './page.css';
import { messageScheduler } from '../shared/blocking.ts';
import { describeDevice } from '../shared/device.ts';
import { mountLabPage } from '../shared/page.ts';
import {
  benchmarkProse,
  proseTable,
  settingsFrom,
  type SurfaceName,
  SURFACES,
} from './benchmark.ts';

const container = document.getElementById('lab');
const stage = document.getElementById('stage');
const ask = document.getElementById('ask');
const next = document.querySelector<HTMLButtonElement>('#next');
if (container === null || stage === null || ask === null || next === null) {
  throw new Error('prose/index.html lacks an element of its frame');
}

const now = (): number => performance.now();
const schedule = messageScheduler();

/**
 * Shows the button that ends a phase of typing by hand, until it is pressed, with what to do: the
 * page is scrolled to the middle of the section, far from the note in the lab's frame.
 */
const finished = (surface: SurfaceName): Promise<void> =>
  new Promise((resolve) => {
    ask.textContent = `${String(SURFACES.indexOf(surface) + 1)} of 3: type two sentences here, then`;
    next.textContent = surface === 'plain' ? 'Finish' : 'Next';
    next.hidden = false;
    next.addEventListener(
      'click',
      () => {
        next.hidden = true;
        resolve();
      },
      { once: true },
    );
  });

mountLabPage({
  container,
  spike: 'prose-typing',
  build: __LAB_BUILD__,
  run: (progress) =>
    benchmarkProse(settingsFrom(location.search), { stage, now, schedule, progress, finished }),
  table: proseTable,
  device: () => describeDevice({ navigator, screen, devicePixelRatio, crossOriginIsolated, now }),
  clock: () => new Date(),
  storage: localStorage,
  clipboard: navigator.clipboard,
});
