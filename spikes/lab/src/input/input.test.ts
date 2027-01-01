import { describe, expect, it } from 'vitest';
import pageHtml from '../../input/index.html?raw';
import labIndexHtml from '../../index.html?raw';
import type { TaskResult } from './guide.ts';
import { FOOTNOTE, proseParts, readProse, readSketch, sketchContent, tidy } from './reading.ts';
import { inputTable } from './results.ts';
import { TASK_IDS, TASKS, tasksFrom } from './tasks.ts';

describe('the tasks', () => {
  it('M00-11h all nine come in order, unless the address names some', () => {
    expect(TASKS.map(({ id }) => id)).toEqual(TASK_IDS);
    expect(tasksFrom('')).toBe(TASKS);
    expect(tasksFrom('?tasks=korean,outdent').map(({ id }) => id)).toEqual(['outdent', 'korean']);
    expect(tasksFrom('?tasks=loro')).toEqual([]);
  });

  it('M00-11i our own binding is tried where another device types at the same time', () => {
    expect(tasksFrom('?binding=text')).toMatchObject([
      { id: 'second-device', ownBinding: true },
      { id: 'second-device-waits', ownBinding: true },
    ]);
  });

  it('M00-11h each asks for a change, written the way an editor is read', () => {
    for (const { id, start, expected, via } of TASKS) {
      expect(expected, id).not.toBe(start);
      for (const reading of [start, expected, via ?? '']) expect(tidy(reading), id).toBe(reading);
    }
  });

  it('M00-11h the other device types while the word is being typed, before a second paragraph', () => {
    const tasks = TASKS.filter(({ secondDevice }) => secondDevice !== undefined);
    expect(tasks.map(({ secondDevice }) => secondDevice?.waits)).toEqual([false, true]);
    for (const { id, start, expected, secondDevice } of tasks) {
      const { when, text } = secondDevice ?? { when: '', text: '' };
      expect(start, id).not.toContain(when);
      expect(expected, id).toContain(when);
      expect(expected.startsWith(text + start.slice(0, 4)), id).toBe(true);
      // With one paragraph the composition survives by chance (tasks.ts).
      expect(proseParts(start), id).toHaveLength(2);
    }
  });

  it('M00-11h the lab links to the page, and it loads its own entry and links back', () => {
    expect(labIndexHtml).toContain('<a href="/input/">');
    expect(pageHtml).toContain('src="/src/input/main.ts"');
    expect(pageHtml).toContain('<a href="/">Spike lab</a>');
  });
});

describe('reading an editor', () => {
  it('M00-11h leaves out what keyboards and browsers add on their own, and nothing else', () => {
    expect(tidy('Ziel:\u00a0日本 \u200b|\ufeffZwei  Leerzeichen. ')).toBe(
      'Ziel: 日本|Zwei  Leerzeichen.',
    );
    expect(tidy(' vorn|')).toBe(' vorn|');
  });

  it('M00-11h names footnotes and parts paragraphs', () => {
    const paragraph = (...content: object[]): object => ({ type: 'paragraph', content });
    const doc = {
      type: 'doc',
      content: [
        paragraph({ type: 'text', text: 'verjährt' }, { type: 'footnote' }),
        { type: 'paragraph' },
      ],
    };
    expect(readProse(doc)).toBe(`verjährt${FOOTNOTE}|`);
    expect(proseParts(`a${FOOTNOTE} b||${FOOTNOTE}`)).toEqual([
      ['a', FOOTNOTE, ' b'],
      [],
      [FOOTNOTE],
    ]);
  });

  it('M00-11h a sketch reads as it was written, level by level', () => {
    for (const reading of ['Frage', 'Frage|>Zweite', 'a|>b|>>c|>d||e|>f']) {
      expect(readSketch(sketchContent(reading))).toBe(reading);
    }
    expect(() => sketchContent('a|>>c')).toThrow('skips a level');
  });
});

describe('the results', () => {
  it('M00-11h show how each task went and what blocked the page', () => {
    const step = { ms: 12.4, longestBlockMs: 7.6 };
    const skipped: TaskResult = {
      task: 'korean',
      outcome: 'skipped',
      error: null,
      answer: null,
      repeated: [],
      judgement: null,
    };
    const different: TaskResult = {
      ...skipped,
      task: 'outdent',
      outcome: 'different',
      judgement: {
        problems: ['text', 'undo does not lead back'],
        text: 'Frage|Zweite Ant',
        page: null,
        otherDevice: null,
        undo: { steps: 2, endsAt: 'Frage' },
        arrival: 'while composing',
        compositions: { started: 3, ended: 2 },
        inputTypes: {},
        viewportHeights: [],
        errors: [],
        log: [],
      },
    };
    const loro = { module: step, compile: step, instantiate: step, wasmTransferred: null };
    const failed: TaskResult = { ...skipped, outcome: 'failed', error: 'Error: broken' };
    const { head, rows } = inputTable({
      binding: 'loro-prosemirror',
      loro,
      tasks: [different, skipped, failed],
    });
    expect(rows.slice(0, 4)).toEqual([
      [
        'A button in the middle of a word',
        'different: text, undo does not lead back; the other device typed while composing',
        '3',
        '2',
      ],
      ['Korean', 'skipped', '–', '–'],
      ['Korean', 'failed: Error: broken', '–', '–'],
      ['Loro’s JavaScript', '12 ms, page blocked for 8 ms at most', '–', '–'],
    ]);
    expect(rows.every((row) => row.length === head.length)).toBe(true);
  });
});
