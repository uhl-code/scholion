// Leads a person through the tasks, one at a time: what to do, the editor to do it in, and buttons
// to finish, start again or skip. Where the text is not the expected one, the person says whether
// they mistyped – the page cannot tell a slip from a fault of the editor.
import { Attempt, type AttemptEnvironment, type Judgement } from './attempt.ts';
import type { InputTask, Phrase, TaskId } from './tasks.ts';

export interface TaskResult {
  readonly task: TaskId;
  /** `failed` when the page itself broke, `error` then says how. */
  readonly outcome: 'as expected' | 'different' | 'skipped' | 'failed';
  readonly error: string | null;
  /** What the person answered to the task's question. */
  readonly answer: string | null;
  /** Attempts the person took back or started over, in full: a slip may hide a fault. */
  readonly repeated: readonly Judgement[];
  /**
   * `null` when nothing was typed; its log is empty when all went well and the task does not ask
   * for it.
   */
  readonly judgement: Judgement | null;
}

export interface GuideEnvironment extends AttemptEnvironment {
  /** Where the tasks go. */
  readonly container: HTMLElement;
}

function make<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  ...children: (Node | string)[]
): HTMLElementTagNameMap[Tag] {
  const element = document.createElement(tag);
  element.append(...children);
  return element;
}

function button(name: string): HTMLButtonElement {
  const element = make('button', name);
  element.type = 'button';
  return element;
}

const phrase = (part: Phrase): Node | string => {
  if (typeof part === 'string') return part;
  const element = make('strong', part.text);
  element.lang = part.lang;
  return element;
};

/** Resolves with the button pressed. */
const pressed = <Name extends string>(
  buttons: Readonly<Record<Name, HTMLButtonElement>>,
): Promise<Name> =>
  new Promise((resolve) => {
    const once = new AbortController();
    for (const [name, element] of Object.entries(buttons) as [Name, HTMLButtonElement][]) {
      element.addEventListener(
        'click',
        () => {
          once.abort();
          resolve(name);
        },
        { signal: once.signal },
      );
    }
  });

interface Question {
  readonly element: HTMLElement;
  readonly answer: () => string | null;
  readonly focus: () => void;
}

function ask({ ask: text, answers }: NonNullable<InputTask['question']>): Question {
  const options = answers.map((answer) => {
    const input = make('input');
    input.type = 'radio';
    input.name = 'input-answer';
    input.value = answer;
    return input;
  });
  const element = make(
    'fieldset',
    make('legend', text),
    ...options.map((input) => make('label', input, ` ${input.value}`)),
  );
  return {
    element,
    answer: () => options.find(({ checked }) => checked)?.value ?? null,
    focus: () => options[0]?.focus(),
  };
}

/** A reading as a person sees it: a line for each block, moved in by its level. */
function shown(reading: string, lang: string): HTMLElement {
  const element = make(
    'dd',
    ...reading.split('|').map((block) => {
      const text = block.replace(/^>*/u, '');
      const line = make('div', text);
      line.style.setProperty(
        'margin-inline-start',
        `${String((block.length - text.length) * 2)}rem`,
      );
      return line;
    }),
  );
  element.lang = lang;
  return element;
}

/** Whether what went wrong may be the person's own doing. */
const mayBeSlip = ({ problems }: Judgement): boolean =>
  problems.includes('text') || problems.includes('done in another way');

/** Shows what stood there next to what was asked for; true when the person wants to type again. */
async function mistyped(
  panel: HTMLElement,
  { expected, lang = 'de' }: InputTask,
  { text, problems }: Judgement,
): Promise<boolean> {
  const message = make(
    'p',
    problems.includes('text')
      ? 'The text is not the one asked for. Was it a slip of yours?'
      : 'The text is right, but a step on the way was left out. Was it a slip of yours?',
  );
  message.tabIndex = -1;
  const buttons = { again: button('My slip: type it again'), keep: button('Not mine: keep it') };
  panel.append(
    message,
    make(
      'dl',
      make('dt', 'Asked for'),
      shown(expected, lang),
      make('dt', 'Stood there'),
      shown(text, lang),
    ),
    make('p', buttons.again, ' ', buttons.keep),
  );
  message.focus();
  return (await pressed(buttons)) === 'again';
}

/** How one attempt ended: `again` when the person starts the task over. */
interface Ended {
  readonly how: 'finished' | 'skipped' | 'again';
  readonly answer: string | null;
  /** `null` when nothing was typed. */
  readonly judgement: Judgement | null;
}

async function attempt(
  task: InputTask,
  heading: string,
  environment: GuideEnvironment,
): Promise<Ended> {
  const { container } = environment;
  const title = make('h2', heading);
  title.id = 'input-task';
  title.tabIndex = -1;
  const editor = make('div');
  editor.className = 'input-editor';
  const question = task.question && ask(task.question);
  const buttons = { done: button('Done'), again: button('Start again'), skip: button('Skip') };
  const row = make('p', buttons.done, ' ', buttons.again, ' ', buttons.skip);
  // Next to the buttons: the page's own status line is far up, out of sight on a phone.
  const note = make('p');
  note.role = 'status';
  const say = (text: string): void => {
    note.textContent = text;
    note.scrollIntoView({ block: 'nearest' });
  };
  const panel = make(
    'section',
    title,
    make('ol', ...task.steps.map((parts) => make('li', ...parts.map(phrase)))),
    editor,
    ...(question ? [question.element] : []),
    row,
    note,
  );
  panel.setAttribute('aria-labelledby', title.id);
  container.replaceChildren(panel);
  title.focus({ preventScroll: true });
  panel.scrollIntoView();

  const open = await Attempt.open(task, editor, environment);
  try {
    let choice: keyof typeof buttons;
    for (;;) {
      choice = await pressed(buttons);
      if (choice !== 'done') break;
      if (!open.used) {
        say('Nothing is typed yet. Skip the task if you leave it out.');
      } else if (question?.answer() === null) {
        say('One question is still open.');
        question.focus();
      } else {
        break;
      }
    }
    note.textContent = '';
    for (const element of Object.values(buttons)) element.disabled = true;
    const answer = question?.answer() ?? null;
    const judgement = open.used ? await open.judge() : null;
    if (choice !== 'done')
      return { how: choice === 'skip' ? 'skipped' : 'again', answer, judgement };
    // Undo has emptied the editor by now; what was typed stands in the question below.
    for (const part of [editor, question?.element, row]) if (part) part.hidden = true;
    const again =
      judgement !== null && mayBeSlip(judgement) && (await mistyped(panel, task, judgement));
    return { how: again ? 'again' : 'finished', answer, judgement };
  } finally {
    open.close();
  }
}

function outcomeOf(
  { keepLog }: InputTask,
  { how, judgement }: Ended,
): Pick<TaskResult, 'outcome' | 'judgement'> {
  if (how === 'skipped' || judgement === null) return { outcome: 'skipped', judgement };
  if (judgement.problems.length > 0) return { outcome: 'different', judgement };
  return {
    outcome: 'as expected',
    judgement: keepLog === true ? judgement : { ...judgement, log: [] },
  };
}

async function lead(
  task: InputTask,
  heading: string,
  environment: GuideEnvironment,
): Promise<TaskResult> {
  const repeated: Judgement[] = [];
  try {
    let ended = await attempt(task, heading, environment);
    while (ended.how === 'again') {
      if (ended.judgement !== null) repeated.push(ended.judgement);
      ended = await attempt(task, heading, environment);
    }
    const { answer } = ended;
    return { task: task.id, error: null, answer, repeated, ...outcomeOf(task, ended) };
  } catch (error) {
    // The other tasks go on, and their results stay.
    return {
      task: task.id,
      outcome: 'failed',
      error: String(error),
      answer: null,
      repeated,
      judgement: null,
    };
  }
}

export async function guide(
  tasks: readonly InputTask[],
  environment: GuideEnvironment,
): Promise<readonly TaskResult[]> {
  const results: TaskResult[] = [];
  for (const [index, task] of tasks.entries()) {
    const heading = `Task ${String(index + 1)} of ${String(tasks.length)}: ${task.title}`;
    results.push(await lead(task, heading, environment));
  }
  environment.container.replaceChildren();
  return results;
}
