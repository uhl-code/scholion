// One attempt at a task: an open editor, watched while a person types, then judged.
import { type InputRecord, InputRecorder, type RecorderEnvironment } from './recorder.ts';
import { tidy } from './reading.ts';
import { openStage, type Stage } from './stage.ts';
import type { InputTask } from './tasks.ts';

/** What went other than expected. */
export type Problem =
  | 'text'
  | 'page differs from editor'
  | 'other device differs from editor'
  | 'undo does not lead back'
  | 'done in another way'
  | 'the other device never typed'
  | 'an error';

export type Arrival = 'while composing' | 'between compositions';

export interface Judgement extends Omit<InputRecord, 'log'> {
  readonly problems: readonly Problem[];
  readonly text: string;
  /** Only where they differ from `text`. */
  readonly page: string | null;
  readonly otherDevice: string | null;
  /** Steps until nothing was left to undo; `endsAt` says what stood there if not the start. */
  readonly undo: { readonly steps: number; readonly endsAt: string | null };
  /** When the other device's text arrived; `null` where none was to come, or none came. */
  readonly arrival: Arrival | null;
  readonly log: readonly string[];
}

export interface AttemptEnvironment extends RecorderEnvironment {
  readonly wait: (ms: number) => Promise<void>;
}

/** ProseMirror reads the last letters up to 50 ms after a composition, the binding right after. */
const SETTLE_MS = 200;
/** How long the other device's text may take once the composition it waits for has ended. */
const ARRIVAL_MS = 2000;
/** More steps than anyone types, for an undo that never says it is at the end. */
const UNDO_LIMIT = 500;

export class Attempt {
  readonly #task: InputTask;
  readonly #host: HTMLElement;
  readonly #stage: Stage;
  readonly #recorder: InputRecorder;
  readonly #wait: AttemptEnvironment['wait'];
  #sent = false;
  #arrival: Arrival | null = null;
  #via = false;
  /** The word was there at once, from a suggestion, before the other device could type. */
  #late = false;

  constructor(task: InputTask, host: HTMLElement, stage: Stage, environment: AttemptEnvironment) {
    this.#task = task;
    this.#host = host;
    this.#stage = stage;
    this.#wait = environment.wait;
    this.#recorder = new InputRecorder(host, environment);
    stage.onChange(() => {
      this.#changed();
    });
  }

  static async open(
    task: InputTask,
    host: HTMLElement,
    environment: AttemptEnvironment,
  ): Promise<Attempt> {
    return new Attempt(task, host, await openStage(host, task), environment);
  }

  /** Whether anything was done in the editor. */
  get used(): boolean {
    return this.#recorder.used || tidy(this.#stage.reading()) !== this.#task.start;
  }

  /** Closes the keyboard and says how the attempt went. */
  async judge(): Promise<Judgement> {
    // A tap on a button leaves the focus, and with it a composition, in the editor on iPadOS.
    this.#stage.element.blur();
    await this.#wait(SETTLE_MS);
    for (let waited = 0; this.#sent && this.#arrival === null && waited < ARRIVAL_MS; waited += 50)
      await this.#wait(50);
    // Undo would bring the caret back, and the keyboard with it.
    this.#host.inert = true;
    const { start, expected, via, secondDevice } = this.#task;
    const record = this.#recorder.stop();
    const text = tidy(this.#stage.reading());
    const page = tidy(this.#stage.onPage());
    const otherDevice = tidy(await this.#stage.elsewhere());
    const before = tidy(`${this.#arrival === null ? '' : (secondDevice?.text ?? '')}${start}`);
    const undo = await this.#undo(before);
    const problems: Problem[] = [];
    const check = (fine: boolean, problem: Problem): void => {
      if (!fine) problems.push(problem);
    };
    check(text === expected, 'text');
    check(page === text, 'page differs from editor');
    check(otherDevice === text, 'other device differs from editor');
    check(undo.endsAt === null, 'undo does not lead back');
    check((via === undefined || this.#via) && !this.#late, 'done in another way');
    check(secondDevice === undefined || this.#arrival !== null, 'the other device never typed');
    check(record.errors.length === 0, 'an error');
    return {
      problems,
      text,
      page: page === text ? null : page,
      otherDevice: otherDevice === text ? null : otherDevice,
      undo,
      arrival: this.#arrival,
      ...record,
    };
  }

  close(): void {
    this.#recorder.stop();
    this.#stage.destroy();
    this.#host.inert = false;
  }

  #changed(): void {
    const { via, secondDevice, expected } = this.#task;
    const reading = tidy(this.#stage.reading());
    this.#via ||= reading === via;
    if (secondDevice === undefined || this.#sent || !reading.includes(secondDevice.when)) return;
    this.#sent = true;
    this.#late = `${secondDevice.text}${reading}` === expected;
    // Not while the editor is still applying the change that this follows.
    setTimeout(() => {
      this.#recorder.note('the other device types');
      this.#stage.receive(secondDevice.text, secondDevice.waits, () => {
        this.#arrival = this.#recorder.composing ? 'while composing' : 'between compositions';
        this.#recorder.note(`its text arrives ${this.#arrival}`);
      });
    }, 0);
  }

  async #undo(before: string): Promise<Judgement['undo']> {
    let steps = 0;
    // To the very end: the text may stand as before while an Enter and its Backspace are left.
    while (steps < UNDO_LIMIT && this.#stage.undo()) {
      steps += 1;
      // The binding brings the selection back in a task of its own.
      await this.#wait(0);
    }
    const reached = tidy(this.#stage.reading());
    return { steps, endsAt: reached === before ? null : reached };
  }
}
