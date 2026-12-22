import { describe, expect, it } from 'vitest';
import labIndexHtml from '../../index.html?raw';
import pageHtml from '../../segmentation/index.html?raw';
import { checkSegmentation, segmentationTable } from './check.ts';

const now = (): number => performance.now();
const pause = (): Promise<void> => Promise.resolve();

describe('the segmentation page', () => {
  it('M00-12 the page is linked from the lab index and loads its own script', () => {
    expect(labIndexHtml).toContain('<a href="/segmentation/">');
    expect(pageHtml).toContain('src="/src/segmentation/main.ts"');
  });

  it('M00-12 checks this engine against the corpus and the common fingerprints', async () => {
    const notes: string[] = [];
    const results = await checkSegmentation(2000, {
      now,
      progress: (note) => notes.push(note),
      pause,
    });

    expect(notes).toHaveLength(3);
    expect(results.languages.map(({ language, misses }) => [language, misses])).toEqual([
      ['de', []],
      ['en', []],
      ['fr', []],
    ]);
    // Without the rules every engine misses many, or the comparison would say nothing.
    for (const { engineCorrect, rulesCorrect } of results.languages) {
      expect(engineCorrect).toBeLessThan(rulesCorrect);
    }
    expect(results.agreement.different).toEqual([]);
    expect(results.timing.words).toBeGreaterThanOrEqual(2000);
  });

  it('M00-12 the table names the parts in which a browser differs', () => {
    const table = segmentationTable({
      languages: [
        {
          language: 'de',
          sentences: 200,
          engineCorrect: 100,
          rulesCorrect: 199,
          legalSentences: 100,
          legalCorrect: 100,
          misses: ['Eins.|Zwei.'],
        },
      ],
      agreement: { parts: 13, different: [2, 5] },
      timing: { words: 100_004, ms: 240.5 },
    });
    expect(table.rows).toEqual([
      ['de', '50.0 % (100/200)', '99.5 % (199/200)', '100.0 % (100/100)'],
      ['Same as every other browser', '', 'no (parts 2, 5)', ''],
      ['100,004 words', '', '240.5 ms', ''],
    ]);
  });
});
