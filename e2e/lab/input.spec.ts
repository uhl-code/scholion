// The page for keyboards and input methods of the spike lab (M00-11h, ADR-0004) in every engine on
// phone and tablet, as it is deployed – with the content security policy and Trusted Types enforced –
// because the maintainer does its tasks on the devices (M00-11i). Playwright's keyboard does them
// everywhere; in Chromium an input method does some of them again, as Android's keyboards do, for
// which every word is a composition. M00-16 removes it with the lab.
import type { Page } from '@playwright/test';
import { expectNoAxeViolations } from '../support/axe.ts';
import { LAB_ORIGIN } from '../support/lab.ts';
import { expect, test } from '../support/test.ts';

test.use({
  consoleExceptions: [
    {
      line: 'console.error: Cannot find the loroNode',
      reason:
        'loro-prosemirror 0.4.4 logs it when the editor starts on an empty sketch and for blocks created in the same transaction (ADR-0004, gap 7)',
    },
  ],
});

interface Judgement {
  readonly problems: readonly string[];
  readonly text: string;
  readonly undo: { readonly steps: number; readonly endsAt: string | null };
  readonly arrival: string | null;
  readonly compositions: { readonly started: number; readonly ended: number };
  readonly log: readonly string[];
}
interface Task {
  readonly task: string;
  readonly outcome: string;
  readonly answer: string | null;
  readonly repeated: readonly Judgement[];
  readonly judgement: Judgement | null;
}
interface Step {
  readonly ms: number;
  readonly longestBlockMs: number;
}
interface Report {
  readonly error: string | null;
  readonly results: {
    readonly loro: Readonly<Record<'module' | 'compile' | 'instantiate', Step>>;
    readonly tasks: readonly Task[];
  };
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const box = (page: Page) => page.locator('#stage').getByRole('textbox');

async function start(page: Page, tasks?: string, binding?: 'text'): Promise<void> {
  const asked = new URLSearchParams({ ...(tasks && { tasks }), ...(binding && { binding }) });
  await page.goto(`${LAB_ORIGIN}/input/?${asked.toString()}`);
  await button(page, 'Run').tap();
}

async function report(page: Page): Promise<Report> {
  const json = page.getByRole('textbox', { name: 'Results as JSON' });
  await expect(json).toBeVisible();
  return JSON.parse(await json.inputValue()) as Report;
}

/** Selects from the start or the end of `from` to the end of `to`, as a finger would. */
async function select(page: Page, from: string, to?: string): Promise<void> {
  await box(page).tap();
  await box(page).evaluate(
    async (editor, [first, last]) => {
      // ProseMirror sets its own selection up to 20 ms after the focus.
      await new Promise((resolve) => setTimeout(resolve, 60));
      const find = (text: string): [Node, number] => {
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          const at = node.textContent?.indexOf(text) ?? -1;
          if (at >= 0) return [node, at];
        }
        throw new Error(`no "${text}" in the editor`);
      };
      const [node, at] = find(first);
      const selection = document.getSelection();
      if (last === undefined) {
        selection?.collapse(node, at + first.length);
      } else {
        const [end, endAt] = find(last);
        selection?.setBaseAndExtent(node, at, end, endAt + last.length);
      }
      await new Promise((resolve) => setTimeout(resolve, 60));
    },
    [from, to] as const,
  );
}

/**
 * Waits until the other device's text is there and the caret back in its paragraph: the binding
 * leaves it at the end of the text for some milliseconds (ADR-0004, M00-11b, gap 2), in which a
 * script types and a person does not.
 */
const otherDevice = (page: Page): Promise<void> =>
  expect
    .poll(() =>
      box(page).evaluate(
        () => document.getSelection()?.anchorNode?.parentElement?.closest('p')?.textContent ?? '',
      ),
    )
    .toMatch(/^Neu: /);

/** The heading of the task `title`, once it is on screen. */
const task = (page: Page, title: string) =>
  expect(
    page.getByRole('heading', { name: new RegExp(`^Task \\d of \\d: ${title}$`) }),
  ).toBeVisible();

/**
 * What stands there when letters are typed one by one and "Neu: " arrives after "ges": the caret
 * stays where it stood in numbers, five characters too far to the left (ADR-0004, M00-11a, gap 1).
 */
const LEFT_BEHIND = {
  'second-device':
    'Neu: Das Gericht hat die Klagterne ges abgewiesen.|Der Kläger legt Berufung ein.',
  'second-device-waits':
    'Neu: Die Behörde hat den Antraterng ges abgelehnt.|Der Bescheid ist bestandskräftig.',
};

test('M00-11h every task can be done as asked, and the page finds nothing wrong', async ({
  page,
}) => {
  await start(page);
  await task(page, 'A sentence');
  await expectNoAxeViolations(page);
  await box(page).tap();
  await page.keyboard.type('Der Erbe haftet für die Schulden des Erblassers. ');
  await button(page, 'Done').tap();

  await task(page, 'A corrected word');
  await select(page, 'nicht', 'g und');
  await page.keyboard.type('nichtig und');
  await button(page, 'Done').tap();

  await task(page, 'Two paragraphs and one again');
  await select(page, 'Satz. ');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('Dazwischen. ');
  await button(page, 'Done').tap();

  await task(page, 'Another device types at the same moment');
  await select(page, 'Klage');
  await page.keyboard.type(' ges');
  await otherDevice(page);
  await page.keyboard.type('tern');
  await button(page, 'Done').tap();
  // The known fault of the binding: see LEFT_BEHIND.
  await button(page, 'Not mine: keep it').tap();

  await task(page, 'Another device waits for your word');
  await select(page, 'Antrag');
  await page.keyboard.type(' ges');
  await otherDevice(page);
  await page.keyboard.type('tern');
  await button(page, 'Done').tap();
  // Without a composition there is nothing to wait for: the same fault.
  await button(page, 'Not mine: keep it').tap();

  await task(page, 'A button in the middle of a word');
  await select(page, 'Zweite');
  await page.keyboard.type(' Ant');
  await button(page, 'Outdent').tap();
  await page.keyboard.type('wort');
  await expectNoAxeViolations(page);
  await button(page, 'Done').tap();
  // The question comes first.
  await expect(page.getByText('One question is still open.')).toBeInViewport();
  await page.getByRole('radio', { name: 'There was none' }).check();
  await button(page, 'Done').tap();

  await task(page, 'A selection across a footnote');
  await select(page, 'verjährt', 'damit');
  await page.keyboard.type('erloschen');
  await page.getByRole('radio', { name: 'Yes, easily' }).check();
  await button(page, 'Done').tap();

  await task(page, 'Japanese');
  await select(page, 'Ziel:');
  await page.keyboard.insertText('日本');
  await button(page, 'Done').tap();

  await task(page, 'Korean');
  await select(page, 'Schrift:');
  await page.keyboard.insertText('한글');
  await button(page, 'Done').tap();

  const { error, results } = await report(page);
  expect(error).toBeNull();
  expect(results.tasks).toHaveLength(9);
  for (const { task: id, outcome, judgement } of results.tasks) {
    const fault = new Map(Object.entries(LEFT_BEHIND)).get(id);
    expect({ id, outcome, problems: judgement?.problems }).toEqual({
      id,
      outcome: fault === undefined ? 'as expected' : 'different',
      problems: fault === undefined ? [] : ['text'],
    });
    if (fault !== undefined) expect(judgement?.text).toBe(fault);
  }
  expect(results.tasks.map(({ answer }) => answer).filter((answer) => answer !== null)).toEqual([
    'There was none',
    'Yes, easily',
  ]);
  const { module, compile, instantiate } = results.loro;
  for (const { ms, longestBlockMs } of [module, compile, instantiate]) {
    // WebKit's clock ticks in whole milliseconds, and the last step may take less.
    expect(ms).toBeGreaterThanOrEqual(0);
    expect(longestBlockMs).toBeLessThanOrEqual(ms + 1);
  }
  expect(module.ms + compile.ms).toBeGreaterThan(0);
  await expect(page.getByRole('table')).toContainText('A selection across a footnote');
  await expect(page.getByRole('heading', { name: 'Results' })).toBeFocused();
  await expectNoAxeViolations(page);
  // At the lower edge of the screen, where the answer to the tap would stand just below it.
  await button(page, 'Copy results').evaluate((copy) => {
    copy.scrollIntoView({ block: 'end' });
  });
  await button(page, 'Copy results').tap();
  await expect(page.getByText(/^Copied\.|does not let the page copy/)).toBeInViewport();
});

test('M00-11h a slip can be typed again, a task skipped, and no task leaves Loro’s start', async ({
  page,
}) => {
  await start(page, 'korean,sentence');
  await task(page, 'A sentence');
  await button(page, 'Done').tap();
  await expect(page.getByText(/^Nothing is typed yet/)).toBeInViewport();
  await box(page).tap();
  await page.keyboard.type('Der Erbe');
  await button(page, 'Start again').tap();
  await expect(box(page)).toHaveText('');
  await box(page).tap();
  await page.keyboard.type('Der Irrtum');
  await button(page, 'Done').tap();
  await expect(page.getByText('Was it a slip of yours?')).toBeFocused();
  await expect(page.getByRole('definition').last()).toHaveText('Der Irrtum');
  await expectNoAxeViolations(page);
  await button(page, 'My slip: type it again').tap();
  await box(page).tap();
  await page.keyboard.type('Noch ein Irrtum');
  await button(page, 'Done').tap();
  await button(page, 'Not mine: keep it').tap();
  await task(page, 'Korean');
  await button(page, 'Skip').tap();

  const [sentence, korean] = (await report(page)).results.tasks;
  expect(sentence).toMatchObject({
    outcome: 'different',
    repeated: [{ text: 'Der Erbe' }, { text: 'Der Irrtum' }],
    judgement: { problems: ['text'], text: 'Noch ein Irrtum' },
  });
  expect(korean).toMatchObject({ outcome: 'skipped', judgement: null });

  await start(page, 'loro');
  expect((await report(page)).results.tasks).toEqual([]);
});

/** Writes a word: `compose` its letters one by one, then `finish` it. */
interface Writer {
  /** `text` is all the word has so far, its first `known` letters already written. */
  readonly compose: (text: string, known?: number) => Promise<void>;
  readonly finish: (text: string) => Promise<void>;
}

/** An input method in Chromium; the other engines offer none, there the keyboard types. */
async function writer(page: Page, composes: boolean): Promise<Writer> {
  if (!composes) {
    return {
      compose: (text, known = 0) => page.keyboard.type(text.slice(known)),
      finish: () => Promise.resolve(),
    };
  }
  const cdp = await page.context().newCDPSession(page);
  return {
    compose: async (text, known = 0) => {
      for (let length = known + 1; length <= text.length; length++) {
        const caret = { selectionStart: length, selectionEnd: length };
        await cdp.send('Input.imeSetComposition', { text: text.slice(0, length), ...caret });
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    },
    finish: async (text) => {
      await cdp.send('Input.insertText', { text });
    },
  };
}

/**
 * What was composed before the change stays, and the input method sends its whole word again, at the
 * caret that was left behind.
 */
const DOUBLED =
  'Neu: Das Gericht hat die Klaggesterne ges abgewiesen.|Der Kläger legt Berufung ein.';

test('M00-11h with an input method, the page tells what broke a composition off', async ({
  page,
  browserName,
}) => {
  const composes = browserName === 'chromium';
  const { compose, finish } = await writer(page, composes);
  await start(page, 'second-device,second-device-waits,outdent');

  await select(page, 'Klage');
  await page.keyboard.type(' ');
  await compose('ges');
  await otherDevice(page);
  await compose('gestern', 3);
  await finish('gestern');
  await button(page, 'Done').tap();
  // Broken off, the input method sends its whole word again (spikes/editor/src/testing/ime.ts);
  // without one, the caret stays behind (ADR-0004, gap 1).
  await button(page, 'Not mine: keep it').tap();

  await task(page, 'Another device waits for your word');
  await select(page, 'Antrag');
  await page.keyboard.type(' ');
  await compose('ges');
  if (composes) {
    // As on Android, where nothing after the word ends the composition: the button does.
    await compose('gestern', 3);
    await expect(box(page)).toContainText(/^Die Behörde hat den Antrag gestern/);
    await button(page, 'Done').tap();
  } else {
    await otherDevice(page);
    await compose('gestern', 3);
    await button(page, 'Done').tap();
    await button(page, 'Not mine: keep it').tap();
  }

  await task(page, 'A button in the middle of a word');
  await select(page, 'Zweite');
  await page.keyboard.type(' ');
  await compose('Ant');
  await button(page, 'Outdent').tap();
  await compose('wort');
  await page.getByRole('radio', { name: 'It stayed as it was' }).check();
  await button(page, 'Done').tap();

  const [atOnce, waits, outdent] = (await report(page)).results.tasks;
  const compositions = (started: number, ended: number) =>
    composes ? { started, ended } : { started: 0, ended: 0 };
  expect(atOnce).toMatchObject({
    outcome: 'different',
    judgement: {
      problems: ['text'],
      arrival: composes ? 'while composing' : 'between compositions',
      compositions: compositions(2, 1),
    },
  });
  expect(atOnce?.judgement?.text).toBe(composes ? DOUBLED : LEFT_BEHIND['second-device']);
  expect(waits).toMatchObject({
    outcome: composes ? 'as expected' : 'different',
    judgement: { arrival: 'between compositions', compositions: compositions(1, 1) },
  });
  // Outdent finishes the first half; the second is a composition of its own, ended by "Done".
  expect(outdent).toMatchObject({
    outcome: 'as expected',
    judgement: { problems: [], compositions: compositions(2, 2) },
  });
  expect(outdent?.judgement?.log.join('\n')).toContain('tap Outdent');
});

test('M00-11i with our own binding, the word stays whole while another device types', async ({
  page,
  browserName,
}) => {
  const composes = browserName === 'chromium';
  const { compose, finish } = await writer(page, composes);
  await start(page, undefined, 'text');

  await select(page, 'Klage');
  await page.keyboard.type(' ');
  await compose('ges');
  await otherDevice(page);
  await compose('gestern', 3);
  await finish('gestern');
  await button(page, 'Done').tap();

  await task(page, 'Another device waits for your word');
  await select(page, 'Antrag');
  await page.keyboard.type(' ');
  await compose('ges');
  if (!composes) await otherDevice(page);
  await compose('gestern', 3);
  await button(page, 'Done').tap();

  const { tasks } = (await report(page)).results;
  const once = composes ? 1 : 0;
  for (const result of tasks) {
    expect(result).toMatchObject({
      outcome: 'as expected',
      // One for the word: nothing breaks it off.
      judgement: { problems: [], compositions: { started: once, ended: once } },
    });
  }
  expect(tasks.map(({ judgement }) => judgement?.arrival)).toEqual([
    composes ? 'while composing' : 'between compositions',
    'between compositions',
  ]);
});
