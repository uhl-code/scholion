// The tasks of the page (M00-11h): what a person does with their own keyboard, and what must stand
// there afterwards. The texts are German, because the maintainer types German; the last two need
// keyboards that most people have to install first, so they come last.

/** Text of an instruction; what is to be typed or tapped stands out and names its language. */
export type Phrase = string | { readonly text: string; readonly lang: string };

export const TASK_IDS = [
  'sentence',
  'correction',
  'paragraphs',
  'second-device',
  'second-device-waits',
  'outdent',
  'selection',
  'japanese',
  'korean',
] as const;
export type TaskId = (typeof TASK_IDS)[number];

export interface InputTask {
  readonly id: TaskId;
  readonly title: string;
  readonly steps: readonly (readonly Phrase[])[];
  readonly surface: 'prose' | 'sketch';
  /** The prose editor bound to Loro with a binding of our own (M00-11k), not loro-prosemirror. */
  readonly ownBinding?: boolean;
  /** The language of the texts, German unless given. */
  readonly lang?: string;
  /** What stands there before and what must stand there after, as reading.ts writes it. */
  readonly start: string;
  readonly expected: string;
  /** A state on the way without which the task was done differently. */
  readonly via?: string;
  /**
   * Another device types `text` at the start of the first paragraph once `when` stands in the
   * editor. These tasks need a second paragraph: the binding replaces the whole document, and with
   * one paragraph only, the composition survives by chance (the selection ends up in it again).
   */
  readonly secondDevice?: { readonly when: string; readonly text: string; readonly waits: boolean };
  /** What only the person can see. */
  readonly question?: { readonly ask: string; readonly answers: readonly string[] };
  /** Keeps the log of events even when all went well: how it went is the point. */
  readonly keepLog?: boolean;
}

const de = (text: string): Phrase => ({ text, lang: 'de' });
const en = (text: string): Phrase => ({ text, lang: 'en' });

export const TASKS: readonly InputTask[] = [
  {
    id: 'sentence',
    title: 'A sentence',
    steps: [
      ['Type: ', de('Der Erbe haftet für die Schulden des Erblassers.')],
      ['Take the words your keyboard suggests wherever they fit.'],
    ],
    surface: 'prose',
    start: '',
    expected: 'Der Erbe haftet für die Schulden des Erblassers.',
  },
  {
    id: 'correction',
    title: 'A corrected word',
    steps: [
      ['Tap the misspelt word ', de('nichtg'), '.'],
      [
        'Choose ',
        de('nichtig'),
        ' from what the keyboard or a menu suggests. If nothing is suggested, correct it by hand.',
      ],
    ],
    surface: 'prose',
    start: 'Der Vertrag ist nichtg und der Kaufpreis zurückzuzahlen.',
    expected: 'Der Vertrag ist nichtig und der Kaufpreis zurückzuzahlen.',
    keepLog: true,
  },
  {
    id: 'paragraphs',
    title: 'Two paragraphs and one again',
    steps: [
      ['Put the caret in front of ', de('Zweiter'), ' and press Enter.'],
      ['Press Backspace once: both sentences stand in one paragraph again.'],
      ['Type: ', de('Dazwischen.'), ' and a space.'],
    ],
    surface: 'prose',
    start: 'Erster Satz. Zweiter Satz.',
    expected: 'Erster Satz. Dazwischen. Zweiter Satz.',
    via: 'Erster Satz.|Zweiter Satz.',
  },
  {
    id: 'second-device',
    title: 'Another device types at the same moment',
    steps: [
      [
        'Put the caret behind ',
        de('Klage'),
        '. Type a space and then, letter by letter and without a suggestion: ',
        de('gestern'),
      ],
      [
        'While you type, another device writes ',
        de('Neu:'),
        ' at the start of the paragraph. Finish the word as if nothing had happened, and leave what then stands there.',
      ],
    ],
    surface: 'prose',
    start: 'Das Gericht hat die Klage abgewiesen.|Der Kläger legt Berufung ein.',
    expected: 'Neu: Das Gericht hat die Klage gestern abgewiesen.|Der Kläger legt Berufung ein.',
    secondDevice: { when: 'Klage ges', text: 'Neu: ', waits: false },
    keepLog: true,
  },
  {
    id: 'second-device-waits',
    title: 'Another device waits for your word',
    steps: [
      [
        'Put the caret behind ',
        de('Antrag'),
        '. Type a space and then, letter by letter and without a suggestion: ',
        de('gestern'),
      ],
      [
        'This time the other device’s ',
        de('Neu:'),
        ' waits for your keyboard as long as it still works on the word (underlined, on Android). With a keyboard that types letter by letter there is nothing to wait for, and it comes at once.',
      ],
    ],
    surface: 'prose',
    start: 'Die Behörde hat den Antrag abgelehnt.|Der Bescheid ist bestandskräftig.',
    expected:
      'Neu: Die Behörde hat den Antrag gestern abgelehnt.|Der Bescheid ist bestandskräftig.',
    secondDevice: { when: 'Antrag ges', text: 'Neu: ', waits: true },
    keepLog: true,
  },
  {
    id: 'outdent',
    title: 'A button in the middle of a word',
    steps: [
      [
        'Tap behind ',
        de('Zweite'),
        '. Type a space and then ',
        de('Ant'),
        ', with no space behind it.',
      ],
      [
        'Tap ',
        en('Outdent'),
        ' (⇤) in the bar above the keyboard. With a hardware keyboard only, press Shift+Tab.',
      ],
      ['Finish the word: type ', de('wort')],
    ],
    surface: 'sketch',
    start: 'Frage|>Zweite',
    expected: 'Frage|Zweite Antwort',
    via: 'Frage|Zweite Ant',
    question: {
      ask: 'What did the on-screen keyboard do when you tapped Outdent?',
      answers: ['It stayed as it was', 'It flickered', 'It closed', 'There was none'],
    },
    keepLog: true,
  },
  {
    id: 'selection',
    title: 'A selection across a footnote',
    steps: [
      [
        'Select from ',
        de('verjährt'),
        ' to ',
        de('damit'),
        ' with the system’s handles: hold the first word, then drag.',
      ],
      ['Type over the selection: ', de('erloschen')],
    ],
    surface: 'prose',
    start: 'Der Anspruch ist verjährt[footnote] und damit nicht durchsetzbar.',
    expected: 'Der Anspruch ist erloschen nicht durchsetzbar.',
    question: {
      ask: 'Could you drag the selection across the footnote’s number?',
      answers: ['Yes, easily', 'Yes, but it jumped or took several tries', 'No'],
    },
    keepLog: true,
  },
  {
    id: 'japanese',
    title: 'Japanese',
    steps: [
      ['Needs a Japanese keyboard with Latin letters (Romaji); skip the task without one.'],
      [
        'Tap behind ',
        de('Ziel:'),
        ', type ',
        en('nihon'),
        ' and choose ',
        { text: '日本', lang: 'ja' },
        ' from what the keyboard suggests.',
      ],
    ],
    surface: 'prose',
    lang: 'ja',
    start: 'Ziel:',
    expected: 'Ziel:日本',
    keepLog: true,
  },
  {
    id: 'korean',
    title: 'Korean',
    steps: [
      ['Needs a Korean keyboard; skip the task without one.'],
      [
        'Tap behind ',
        de('Schrift:'),
        ' and type these letters one after the other: ',
        { text: 'ㅎ ㅏ ㄴ ㄱ ㅡ ㄹ', lang: 'ko' },
        '. They become ',
        { text: '한글', lang: 'ko' },
        '.',
      ],
    ],
    surface: 'prose',
    lang: 'ko',
    start: 'Schrift:',
    expected: 'Schrift:한글',
    keepLog: true,
  },
];

/**
 * All tasks, or with `?tasks=outdent,korean` only those named, in the page's order. A name that is
 * none, such as `?tasks=loro`, leaves only the measurement of Loro's start. `?binding=text` asks for
 * the tasks with another device, in an editor with our own binding.
 */
export function tasksFrom(search: string): readonly InputTask[] {
  const address = new URLSearchParams(search);
  const asked = address.get('tasks');
  const names = new Set(asked?.split(','));
  const tasks = asked === null ? TASKS : TASKS.filter(({ id }) => names.has(id));
  return address.get('binding') === 'text'
    ? tasks
        .filter(({ secondDevice }) => secondDevice !== undefined)
        .map((task) => ({ ...task, ownBinding: true }))
    : tasks;
}
