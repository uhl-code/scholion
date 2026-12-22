// What a keyboard makes of a task: the compositions it opened, the kinds of input it sent, what it
// did to the screen, and a log to read when something went wrong.

const LOG_LIMIT = 150;
const HEIGHT_LIMIT = 40;

export interface InputRecord {
  /** More started than ended: the page, or the browser, broke some off. */
  readonly compositions: { readonly started: number; readonly ended: number };
  /** How often each `inputType` came. */
  readonly inputTypes: Readonly<Record<string, number>>;
  /** Heights of the visible part of the page, one per change: the on-screen keyboard. */
  readonly viewportHeights: readonly number[];
  /** What was thrown meanwhile where nobody caught it: in the editor, the binding or Loro. */
  readonly errors: readonly string[];
  /** Milliseconds since the first event, and what happened. */
  readonly log: readonly string[];
}

export interface RecorderEnvironment {
  readonly now: () => number;
  readonly viewport: Pick<VisualViewport, 'height' | 'addEventListener'> | null;
  /** Where uncaught errors are reported: the window. */
  readonly reports: Pick<EventTarget, 'addEventListener'>;
}

/** Keys worth a line: an on-screen keyboard calls every letter `Unidentified` or `Process`. */
const isNamedKey = (key: string): boolean =>
  key.length > 1 && key !== 'Unidentified' && key !== 'Process';

export class InputRecorder {
  readonly #now: () => number;
  readonly #viewport: RecorderEnvironment['viewport'];
  readonly #stop = new AbortController();
  readonly #inputTypes: Record<string, number> = {};
  readonly #heights: number[] = [];
  readonly #errors: string[] = [];
  readonly #log: string[] = [];
  #begun: number | undefined;
  #started = 0;
  #ended = 0;

  constructor(target: HTMLElement, { now, viewport, reports }: RecorderEnvironment) {
    this.#now = now;
    this.#viewport = viewport;
    const { signal } = this.#stop;
    const on = <Name extends keyof HTMLElementEventMap>(
      name: Name,
      listener: (event: HTMLElementEventMap[Name]) => void,
    ): void => {
      // Before the editor, which may stop an event or change the page under it.
      target.addEventListener(name, listener, { capture: true, signal });
    };
    on('compositionstart', ({ data }) => {
      this.#started += 1;
      this.note(`composition starts "${data}"`);
    });
    on('compositionend', ({ data }) => {
      this.#ended += 1;
      this.note(`composition ends "${data}"`);
    });
    on('beforeinput', (event) => {
      const { inputType, data } = event;
      this.#inputTypes[inputType] = (this.#inputTypes[inputType] ?? 0) + 1;
      const selected = target.ownerDocument.getSelection()?.toString() ?? '';
      const over = selected === '' || event.isComposing ? '' : ` over "${selected}"`;
      this.note(`${inputType}${data === null ? '' : ` "${data}"`}${over}`);
    });
    on('keydown', ({ key }) => {
      if (isNamedKey(key)) this.note(`key ${key}`);
    });
    on('click', ({ target: clicked }) => {
      const button = clicked instanceof Element ? clicked.closest('button') : null;
      if (button !== null) this.note(`tap ${button.ariaLabel ?? button.textContent}`);
    });
    on('focusin', () => {
      this.note('focus');
    });
    on('focusout', () => {
      this.note('blur');
    });
    const failed = (event: Event): void => {
      const cause: unknown =
        event instanceof ErrorEvent
          ? (event.error ?? event.message)
          : event instanceof PromiseRejectionEvent
            ? event.reason
            : event.type;
      this.#errors.push(String(cause));
      this.note(`error ${String(cause)}`);
    };
    reports.addEventListener('error', failed, { signal });
    reports.addEventListener('unhandledrejection', failed, { signal });
    this.#resized();
    viewport?.addEventListener(
      'resize',
      () => {
        this.#resized();
      },
      { signal },
    );
  }

  /** Whether the keyboard has sent anything. */
  get used(): boolean {
    return this.#started > 0 || Object.keys(this.#inputTypes).length > 0;
  }

  get composing(): boolean {
    return this.#started > this.#ended;
  }

  note(what: string): void {
    const now = this.#now();
    this.#begun ??= now;
    if (this.#log.length < LOG_LIMIT) {
      this.#log.push(`${String(Math.round(now - this.#begun))} ${what}`);
    } else if (this.#log.length === LOG_LIMIT) {
      this.#log.push('… and more');
    }
  }

  stop(): InputRecord {
    this.#stop.abort();
    return {
      compositions: { started: this.#started, ended: this.#ended },
      inputTypes: this.#inputTypes,
      viewportHeights: this.#heights,
      errors: this.#errors,
      log: this.#log,
    };
  }

  #resized(): void {
    const height = Math.round(this.#viewport?.height ?? 0);
    if (height === 0 || height === this.#heights.at(-1)) return;
    if (this.#heights.length > 0) this.note(`viewport ${String(height)}`);
    if (this.#heights.length < HEIGHT_LIMIT) this.#heights.push(height);
  }
}
