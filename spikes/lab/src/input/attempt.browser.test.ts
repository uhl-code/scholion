// How the page judges a task (M00-11h). Typing itself is tested on the page (e2e/lab/input.spec.ts);
// here stands what must not go wrong unseen: that a task starts as it says, and that a fault of the
// editor would be told apart from a slip.
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { messageScheduler } from '../shared/blocking.ts';
import { Attempt } from './attempt.ts';
import { guide } from './guide.ts';
import { InputRecorder } from './recorder.ts';
import type { Stage } from './stage.ts';
import { startLoroMeasured } from './startup.ts';
import { type InputTask, TASKS, type TaskId } from './tasks.ts';

const now = (): number => performance.now();
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const taskOf = (id: TaskId): InputTask => {
  const task = TASKS.find((candidate) => candidate.id === id);
  if (task === undefined) throw new Error(`no task ${id}`);
  return task;
};

const reports = new EventTarget();
const environment = { now, wait, viewport: null, reports };

let opened: Attempt | undefined;

async function open(task: InputTask): Promise<{ attempt: Attempt; box: HTMLElement }> {
  await startLoroMeasured({ now, schedule: messageScheduler() });
  const host = document.createElement('div');
  document.body.append(host);
  const attempt = await Attempt.open(task, host, environment);
  opened = attempt;
  const box = host.querySelector<HTMLElement>('[contenteditable]');
  if (box === null) throw new Error('the editor has no text box');
  return { attempt, box };
}

afterEach(() => {
  opened?.close();
  opened = undefined;
  document.body.replaceChildren();
});

describe('an attempt at a task', () => {
  it.each(TASKS)('M00-11h starts with the text of the task: $id', async (task) => {
    const { attempt } = await open(task);
    expect(attempt.used).toBe(false);
    const { text, page, otherDevice, undo } = await attempt.judge();
    expect({ text, page, otherDevice }).toEqual({
      text: task.start,
      page: null,
      otherDevice: null,
    });
    expect(undo).toEqual({ steps: 0, endsAt: null });
  });

  it('M00-11h tells what was typed, and undo leads back to the start', async () => {
    const { attempt, box } = await open({ ...taskOf('sentence'), expected: 'Der Erbe haftet.' });
    await userEvent.click(box);
    await userEvent.keyboard('Der Erbe haftet. ');
    expect(attempt.used).toBe(true);
    const judgement = await attempt.judge();
    expect(judgement).toMatchObject({ problems: [], text: 'Der Erbe haftet.' });
    expect(judgement.undo.endsAt).toBeNull();
    expect(judgement.undo.steps).toBeGreaterThan(0);
    expect(document.activeElement).not.toBe(box);
  });

  it('M00-11h the right text done in another way, or without the other device, is not as asked', async () => {
    const via = await open({ ...taskOf('sentence'), expected: 'ab', via: 'a|b' });
    await userEvent.click(via.box);
    await userEvent.keyboard('ab');
    expect((await via.attempt.judge()).problems).toEqual(['done in another way']);
    via.attempt.close();

    const secondDevice = { when: 'never', text: 'Neu: ', waits: false };
    const alone = await open({ ...taskOf('sentence'), expected: 'ab', secondDevice });
    await userEvent.click(alone.box);
    await userEvent.keyboard('ab');
    const { problems, arrival } = await alone.attempt.judge();
    expect({ problems, arrival }).toEqual({
      problems: ['the other device never typed'],
      arrival: null,
    });
  });

  it('M00-11h undo goes on to the very first step, though the text stood as before earlier', async () => {
    const { attempt, box } = await open({ ...taskOf('sentence'), start: 'ab' });
    await userEvent.click(box);
    await userEvent.keyboard('{End}{Enter}{Backspace}');
    const { text, undo } = await attempt.judge();
    expect(text).toBe('ab');
    expect(undo).toEqual({ steps: 2, endsAt: null });
  });

  /** An editor that does what a test says, for what a real one cannot be made to do. */
  const pretend = (does: Partial<Stage>): Stage => ({
    element: document.createElement('div'),
    reading: () => '',
    onPage: () => '',
    elsewhere: () => Promise.resolve(''),
    onChange: () => undefined,
    receive: () => undefined,
    undo: () => false,
    destroy: () => undefined,
    ...does,
  });
  const attemptOn = (task: InputTask, stage: Stage): Attempt =>
    new Attempt(task, document.createElement('div'), stage, environment);

  it.each([
    ['letter by letter', ['Klage', 'Klage ges', 'Klage gestern'], []],
    ['at once, from a suggestion', ['Klage', 'Klage gestern'], ['done in another way']],
  ])('M00-11h a word typed %s while another device types', async (_name, readings, expected) => {
    let reading = '';
    let changed = (): void => undefined;
    const read = (): string => reading;
    const stage = pretend({
      reading: read,
      onPage: read,
      elsewhere: () => Promise.resolve(reading),
      onChange: (listener) => {
        changed = listener;
      },
      receive: (text, _waits, arrived) => {
        reading = `${text}${reading}`;
        arrived();
      },
      undo: () => {
        reading = 'Neu: Klage';
        return false;
      },
    });
    const secondDevice = { when: 'Klage ges', text: 'Neu: ', waits: false };
    const task = { ...taskOf('second-device'), start: 'Klage', secondDevice };
    const attempt = attemptOn({ ...task, expected: 'Neu: Klage gestern' }, stage);
    for (const next of readings) {
      reading = reading.startsWith('Neu: ') ? `Neu: ${next}` : next;
      changed();
      await wait(10);
    }
    const { problems, text, arrival } = await attempt.judge();
    expect({ problems, text, arrival }).toEqual({
      problems: expected,
      text: 'Neu: Klage gestern',
      arrival: 'between compositions',
    });
  });

  it('M00-11h tells a fault of the editor apart from a slip', async () => {
    // An editor whose page doubled a letter, whose text never left it and whose undo forgets one.
    const steps = ['Der', 'Der E'];
    let reading = 'Der Erbe';
    const stage = pretend({
      reading: () => reading,
      onPage: () => 'Der Errbe',
      elsewhere: () => Promise.resolve('Der E'),
      undo: () => {
        const before = steps.pop();
        reading = before ?? reading;
        return before !== undefined;
      },
    });
    const judgement = await attemptOn(
      { ...taskOf('sentence'), expected: 'Der Erbe' },
      stage,
    ).judge();
    expect(judgement).toMatchObject({
      problems: [
        'page differs from editor',
        'other device differs from editor',
        'undo does not lead back',
      ],
      text: 'Der Erbe',
      page: 'Der Errbe',
      otherDevice: 'Der E',
      undo: { steps: 2, endsAt: 'Der' },
    });
  });
});

describe('the tasks one after another', () => {
  const press = async (name: string): Promise<void> => {
    await userEvent.click(page.getByRole('button', { name, exact: true }));
  };
  const box = page.getByRole('textbox');

  it('M00-11h a task that breaks the page leaves the others and their results', async () => {
    await startLoroMeasured({ now, schedule: messageScheduler() });
    const container = document.createElement('div');
    document.body.append(container);
    const broken: InputTask = { ...taskOf('outdent'), start: 'a|>>c' };
    const results = guide([taskOf('korean'), broken, taskOf('japanese')], {
      ...environment,
      container,
    });
    await press('Skip');
    await expect.element(page.getByRole('heading')).toHaveTextContent('Task 3 of 3: Japanese');
    await press('Skip');
    expect(await results).toMatchObject([
      { task: 'korean', outcome: 'skipped', error: null, judgement: null },
      { task: 'outdent', outcome: 'failed', error: 'Error: "a|>>c" skips a level' },
      { task: 'japanese', outcome: 'skipped', error: null },
    ]);
  });

  it('M00-11h what was typed is kept, also when the task is started again or skipped', async () => {
    await startLoroMeasured({ now, schedule: messageScheduler() });
    const container = document.createElement('div');
    document.body.append(container);
    const results = guide([taskOf('sentence')], { ...environment, container });
    await userEvent.click(box);
    await userEvent.keyboard('eins');
    await press('Start again');
    await expect.element(box).toHaveTextContent('');
    await userEvent.click(box);
    await userEvent.keyboard('zwei');
    await press('Skip');
    expect(await results).toMatchObject([
      { outcome: 'skipped', repeated: [{ text: 'eins' }], judgement: { text: 'zwei' } },
    ]);
  });
});

describe('the record of an attempt', () => {
  const fire = (target: HTMLElement, event: Event): void => {
    target.dispatchEvent(event);
  };

  it('M00-11h counts compositions and kinds of input, and logs them with their letters', () => {
    const box = document.createElement('div');
    let time = 1000;
    const viewport = Object.assign(new EventTarget(), { height: 700.4 });
    const recorder = new InputRecorder(box, {
      now: () => time,
      viewport,
      reports,
    });
    expect(recorder.used).toBe(false);
    fire(box, new CompositionEvent('compositionstart', { data: '' }));
    expect(recorder.composing).toBe(true);
    time += 20.6;
    fire(box, new InputEvent('beforeinput', { inputType: 'insertCompositionText', data: 'に' }));
    fire(box, new CompositionEvent('compositionend', { data: 'に' }));
    fire(box, new InputEvent('beforeinput', { inputType: 'deleteContentBackward' }));
    fire(box, new KeyboardEvent('keydown', { key: 'Unidentified' }));
    fire(box, new KeyboardEvent('keydown', { key: 'a' }));
    fire(box, new KeyboardEvent('keydown', { key: 'Enter' }));
    reports.dispatchEvent(new ErrorEvent('error', { error: new RangeError('out of place') }));
    viewport.height = 400;
    viewport.dispatchEvent(new Event('resize'));
    viewport.dispatchEvent(new Event('resize'));
    expect(recorder.used).toBe(true);
    expect(recorder.composing).toBe(false);

    const record = recorder.stop();
    fire(box, new CompositionEvent('compositionstart', { data: '' }));
    expect(record).toEqual({
      compositions: { started: 1, ended: 1 },
      inputTypes: { insertCompositionText: 1, deleteContentBackward: 1 },
      viewportHeights: [700, 400],
      errors: ['RangeError: out of place'],
      log: [
        '0 composition starts ""',
        '21 insertCompositionText "に"',
        '21 composition ends "に"',
        '21 deleteContentBackward',
        '21 key Enter',
        '21 error RangeError: out of place',
        '21 viewport 400',
      ],
    });
  });

  it('M00-11h stays short enough to paste', () => {
    const recorder = new InputRecorder(document.createElement('div'), environment);
    for (let index = 0; index < 1000; index++) recorder.note('x');
    const { log } = recorder.stop();
    expect(log).toHaveLength(151);
    expect(log.at(-1)).toBe('… and more');
  });
});
