// The typing measurement and its page in each engine, on a short section: what is typed by script
// and by hand reaches the text, and the numbers say so. The page's own file is tried by the
// end-to-end performance test (e2e/perf/prose-typing.spec.ts).
import '@scholion/spike-editor/prose.css';
import { startLoro } from '@scholion/spike-crdt';
import { LoroDoc } from 'loro-crdt/web';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { messageScheduler } from '../shared/blocking.ts';
import { benchmarkProse, type ProseEnvironment, proseTable, SURFACES } from './benchmark.ts';
import { writeSection } from './section.ts';
import { typeByScript } from './typing.ts';

const now = (): number => performance.now();
const frame = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });

afterEach(() => {
  document.body.replaceChildren();
});

function stage(): HTMLElement {
  const element = document.createElement('div');
  document.body.append(element);
  return element;
}

describe('typing in a section', () => {
  it.each(['tree', 'text'] as const)(
    'M00-11a, M00-11k measures the editor with and without Loro and the plain element, by script and by hand, bound as a %s',
    async (binding) => {
      const asked: string[] = [];
      const environment: ProseEnvironment = {
        stage: stage(),
        now,
        schedule: messageScheduler(),
        progress: () => undefined,
        finished: async (surface) => {
          asked.push(surface);
          const paragraph = document.getSelection()?.anchorNode?.parentElement?.closest('p');
          const before = paragraph?.textContent.length ?? 0;
          await userEvent.keyboard('sechs!');
          expect(paragraph?.textContent.length).toBe(before + 6);
        },
      };
      const results = await benchmarkProse(
        { words: 600, characters: 4, layout: 'visible', binding },
        environment,
      );

      expect(results.section.words).toBeGreaterThanOrEqual(600);
      expect(results.section.footnotes).toBeGreaterThan(0);
      expect(results.section.citations).toBeGreaterThan(0);
      for (const surface of SURFACES) {
        expect(results.byScript[surface].map(({ place }) => place)).toEqual([
          'start',
          'middle',
          'end',
        ]);
        for (const { work } of results.byScript[surface]) expect(work.runs).toBe(4);
      }
      expect(asked).toEqual([...SURFACES]);
      for (const hand of SURFACES.map((surface) => results.byHand[surface])) {
        expect(hand?.keystrokes).toBe(6);
        expect(hand?.handled?.runs).toBe(6);
        expect(hand?.painted?.runs).toBe(6);
        // Painted after it was written, never before.
        expect(hand?.painted?.minMs ?? 0).toBeGreaterThanOrEqual(hand?.handled?.minMs ?? 0);
      }
      const table = proseTable(results);
      expect(table.rows).toHaveLength(9 + 9 + 2);
      expect(table.rows.every((row) => row.length === table.head.length)).toBe(true);
    },
  );

  it('M00-11a a phase in which nobody types says so', async () => {
    const results = await benchmarkProse(
      { words: 200, characters: 1, layout: 'all', binding: 'tree' },
      {
        stage: stage(),
        now,
        schedule: messageScheduler(),
        progress: () => undefined,
        finished: () => Promise.resolve(),
      },
    );
    expect(results.byHand).toEqual({ loro: null, prosemirror: null, plain: null });
    expect(proseTable(results).rows).toHaveLength(9 + 2);
  });

  it('M00-11a stops when typing does not reach the text', async () => {
    const element = stage();
    const paragraph = document.createElement('p');
    paragraph.textContent = 'Long enough to hold a caret, but not editable.';
    element.append(paragraph);
    await expect(
      typeByScript({ element, length: () => element.textContent.length }, 1, { now, frame }),
    ).rejects.toThrow('typing at the start did not reach the text');
  });
});

describe('the section', () => {
  it('M00-11a is the same for the same seed and holds the words it says', async () => {
    await startLoro(now);
    const write = (seed: number) => {
      const doc = new LoroDoc();
      const { stats } = writeSection(doc, 'prose:sec-0000000a', 500, seed);
      return { stats, json: JSON.stringify(doc.toJSON()) };
    };
    expect(write(1)).toEqual(write(1));
    expect(write(1).json).not.toBe(write(2).json);
    expect(write(1).stats.words).toBeGreaterThanOrEqual(500);
  });
});

it('M00-11a the test page has a keyboard to type with', async () => {
  // Guards the by-hand test above: keys reach an editable element in this engine at all.
  const box = document.createElement('div');
  box.contentEditable = 'true';
  box.setAttribute('role', 'textbox');
  document.body.append(box);
  await userEvent.click(page.getByRole('textbox'));
  await userEvent.keyboard('ab');
  expect(box.textContent).toBe('ab');
});
