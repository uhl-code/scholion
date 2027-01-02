// Who has to wait while an input method composes, and for how long
// (docs/tech/editor.md#input-methods). Whatever makes the editor draw the composed letters again
// breaks the composition off and can double the word, and what reaches Loro reaches the editor. So
// everything that changes the document without coming from the author's keys goes through here.

/** An author who pauses this long in a word is not busy with it; what waits may come. */
export const REST_MS = 5_000;
/** Nothing waits longer than this, however busily the author composes. */
export const LIMIT_MS = 60_000;
/** An editor that was told to finish and never says that it has is not waited for any longer. */
export const FINISH_MS = 1_000;

/** Runs something later, unless it is taken back: `setTimeout` in the app, a fake clock in tests. */
export type Schedule = (run: () => void, ms: number) => () => void;

/** What the editor tells of the composition it is in. */
export interface Composition {
  /** Another letter, or another choice: the author is busy. */
  readonly goesOn: () => void;
  /** It is over, and its last letters are in the document. */
  readonly isOver: () => void;
}

type Task = () => void;

interface Running {
  readonly finish: () => void;
  isFinishing: boolean;
  isOver: boolean;
}

export class Gate {
  readonly #schedule: Schedule;
  readonly #report: (error: unknown) => void;
  /** There is only one in a project: an input method writes where the caret is. */
  #running: Running | undefined;
  /** The author's own commands, and behind them everything else. */
  readonly #commands: Task[] = [];
  readonly #changes: Task[] = [];
  /** Until the author has paused for long enough. */
  #rest: Task | undefined;
  /** Until nothing may wait any longer, from one composition to the next. */
  #limit: Task | undefined;
  #isDue = false;
  /** Until an editor that is finishing its composition is not waited for any longer. */
  #patience: Task | undefined;
  #isReleasing = false;

  /** `report` hears of errors: none of them is the fault of whoever calls at that moment. */
  constructor(schedule: Schedule, report: (error: unknown) => void) {
    this.#schedule = schedule;
    this.#report = report;
  }

  /**
   * An editor begins to compose. `finish` ends the composition and keeps its text; whether at once
   * or a moment later, `isOver` tells. An editor that closes composes no more and says so too.
   */
  begin(finish: () => void): Composition {
    const composition: Running = { finish, isFinishing: false, isOver: false };
    this.#takeOn(composition);
    return {
      goesOn: () => {
        // One that was not waited for any longer composes after all.
        if (this.#running === undefined && !composition.isOver) this.#takeOn(composition);
        else if (this.#running === composition) this.#restart();
      },
      isOver: () => {
        composition.isOver = true;
        if (this.#running === composition) this.#release();
      },
    };
  }

  /**
   * For a change that the author did not make just now – another device's, an import, a repair: runs
   * at once, or in its turn when the composition is over.
   */
  whenQuiet(task: Task): void {
    this.#changes.push(task);
    if (this.#running === undefined) this.#release();
    else this.#startClocks();
  }

  /**
   * For a command of the author's from a button, a menu or a gesture: finishes the composition and
   * runs then, ahead of what waits, because the author chose it without having seen that.
   */
  atOnce(task: Task): void {
    this.#commands.push(task);
    if (this.#running === undefined) this.#release();
    else this.#finish();
  }

  /** One of which nobody said that it is over was broken off without an event. */
  #takeOn(composition: Running): void {
    composition.isFinishing = false;
    this.#running = composition;
    if (!this.#isUrgent) {
      this.#patience?.();
      this.#patience = undefined;
    }
    this.#restart();
  }

  /** What was due in the composition before is not put off by another one. */
  get #isUrgent(): boolean {
    return this.#isDue || this.#commands.length > 0;
  }

  /** The author is busy. */
  #restart(): void {
    this.#rest?.();
    this.#rest = undefined;
    this.#startClocks();
  }

  /** Nobody is in a hurry while nothing waits. */
  #startClocks(): void {
    if (this.#running?.isFinishing !== false) return;
    if (this.#commands.length + this.#changes.length === 0) return;
    const isUrgent = this.#isUrgent;
    // Never in this very call, because whoever begins a composition does not hold it yet.
    this.#rest ??= this.#schedule(
      () => {
        this.#finish();
      },
      isUrgent ? 0 : REST_MS,
    );
    if (isUrgent) return;
    this.#limit ??= this.#schedule(() => {
      this.#isDue = true;
      this.#finish();
    }, LIMIT_MS);
  }

  #finish(): void {
    const running = this.#running;
    if (running?.isFinishing !== false) return;
    running.isFinishing = true;
    this.#rest?.();
    this.#rest = undefined;
    this.#patience ??= this.#schedule(() => {
      this.#release();
    }, FINISH_MS);
    try {
      running.finish();
    } catch (error) {
      this.#report(error);
      if (this.#running === running) this.#release();
    }
  }

  /** The composition is over. */
  #release(): void {
    this.#running = undefined;
    this.#rest?.();
    this.#patience?.();
    this.#rest = undefined;
    this.#patience = undefined;
    // A task can hand in another one, which then has its turn.
    if (this.#isReleasing) return;
    this.#isReleasing = true;
    // A task can also make the editor compose again, and then the others wait for that.
    while (this.#isQuiet()) {
      const task = this.#commands.shift() ?? this.#changes.shift();
      if (task === undefined) break;
      try {
        task();
      } catch (error) {
        // One that fails must not keep back those behind it.
        this.#report(error);
      }
    }
    this.#isReleasing = false;
    if (this.#commands.length + this.#changes.length > 0) return;
    this.#limit?.();
    this.#limit = undefined;
    this.#isDue = false;
  }

  #isQuiet(): boolean {
    return this.#running === undefined;
  }
}
