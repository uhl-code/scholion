// Entry of the page input/index.html. The editors load after Loro's start was measured, because
// they bring Loro's code with them.
import '@scholion/spike-editor/outliner.css';
import '@scholion/spike-editor/prose.css';
import './page.css';
import { messageScheduler } from '../shared/blocking.ts';
import { describeDevice } from '../shared/device.ts';
import { mountLabPage } from '../shared/page.ts';
import { type InputResults, inputTable } from './results.ts';
import { startLoroMeasured } from './startup.ts';
import { tasksFrom } from './tasks.ts';

function part(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`input/index.html has no element #${id}`);
  return element;
}
const container = part('lab');
const stage = part('stage');

const now = (): number => performance.now();

async function run(progress: (note: string) => void): Promise<InputResults> {
  progress('Measuring how Loro starts…');
  const loro = await startLoroMeasured({ now, schedule: messageScheduler() });
  const { guide } = await import('./guide.ts');
  progress('The tasks are below.');
  const asked = tasksFrom(location.search);
  const tasks = await guide(asked, {
    container: stage,
    now,
    viewport: visualViewport,
    reports: window,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  container.scrollIntoView();
  const isOurs = asked.some(({ ownBinding }) => ownBinding);
  return { binding: isOurs ? 'text' : 'loro-prosemirror', loro, tasks };
}

mountLabPage({
  container,
  spike: 'input',
  build: __LAB_BUILD__,
  run,
  table: inputTable,
  device: () => describeDevice({ navigator, screen, devicePixelRatio, crossOriginIsolated, now }),
  clock: () => new Date(),
  storage: localStorage,
  clipboard: navigator.clipboard,
});
