// Entry of the page slow-visit/index.html (M00-07b). One press of Run leads through both visits: to
// the page whose script is held back, back here to the question what was to be seen, and on.
import { describeDevice } from '../shared/device.ts';
import { mountLabPage } from '../shared/page.ts';
import { trustedWorkerUrl } from '../shared/worker-url.ts';
import type { Visit } from './visit.ts';

/** The app's first page as it is, and with the font files left to the script (config/slow-visit.ts). */
const PAGES = ['app', 'fonts-later'] as const;
const ANSWERS = {
  nothing: 'Nothing, or still this page',
  bar: 'A bar with the name',
  message: 'A bar with the name, and later a message',
} as const satisfies Record<NonNullable<Visit['saw']>, string>;

/** The same as in arrival.ts. */
const KEY = 'slow-visits';
const stored = (): Visit[] => JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as Visit[];

const element = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`slow-visit/index.html has no element #${id}`);
  return found;
};
const now = (): number => performance.now();
const asked = new URLSearchParams(location.search).get('hold') ?? '';
// Longer than the ten seconds after which the page says that it has not loaded.
const hold = /^\d{1,5}$/.test(asked) ? asked : '16000';
const workerUrl = trustedWorkerUrl(`/slow-visit/worker.js?hold=${hold}`);

const registration = () => navigator.serviceWorker.getRegistration('/slow-visit/');
async function cleanUp(): Promise<void> {
  sessionStorage.removeItem(KEY);
  await (await registration())?.unregister();
}

function ask(): Promise<keyof typeof ANSWERS> {
  const question = document.createElement('h2');
  question.textContent = 'What was on the screen while you waited?';
  question.tabIndex = -1;
  const stage = element('stage');
  return new Promise((resolve) => {
    const buttons = (Object.keys(ANSWERS) as (keyof typeof ANSWERS)[]).map((answer) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = ANSWERS[answer];
      button.addEventListener('click', () => {
        stage.replaceChildren();
        resolve(answer);
      });
      const line = document.createElement('p');
      line.append(button);
      return line;
    });
    stage.replaceChildren(question, ...buttons);
    question.focus();
  });
}

async function run(progress: (note: string) => void): Promise<readonly Visit[]> {
  for (;;) {
    const visits = stored();
    const last = visits.at(-1);
    if (last?.saw === null) {
      progress('Answer the question above.');
      last.saw = await ask();
      sessionStorage.setItem(KEY, JSON.stringify(visits));
      continue;
    }
    const next = PAGES[visits.length];
    if (next === undefined) {
      await cleanUp();
      return visits;
    }
    progress('Opening the page. Watch the screen.');
    // Without this list, arrival.ts notes nothing: the page was not opened from here.
    sessionStorage.setItem(KEY, JSON.stringify(visits));
    // The second visit keeps the worker of the first, with the time that was asked for.
    if ((await registration()) === undefined)
      await navigator.serviceWorker.register(workerUrl, { scope: '/slow-visit/' });
    await navigator.serviceWorker.ready;
    location.assign(`/slow-visit/${next}/`);
    // The page ends here.
    await new Promise(() => undefined);
  }
}

// What a run left behind that was given up in the middle of its first visit.
if ('serviceWorker' in navigator && stored().length === 0) await cleanUp();

mountLabPage({
  container: element('lab'),
  spike: 'slow-visit',
  build: __LAB_BUILD__,
  run,
  table: (visits) => ({
    caption: 'Two visits with the script held back',
    head: ['Page', 'First paint', 'Script', 'Seen'],
    rows: visits.map(({ page, paintedMs, scriptMs, saw }) => [
      page === 'app' ? 'The app as it is' : 'Fonts left to the script',
      paintedMs === null ? 'none before the script' : `${String(paintedMs)} ms`,
      `${String(scriptMs)} ms`,
      saw === null ? '' : ANSWERS[saw],
    ]),
  }),
  device: () => describeDevice({ navigator, screen, devicePixelRatio, crossOriginIsolated, now }),
  clock: () => new Date(),
  storage: localStorage,
  clipboard: navigator.clipboard,
  autoRun: stored().length > 0,
});
