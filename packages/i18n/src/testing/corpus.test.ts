import { describe, expect, it } from 'vitest';
import { EXPECTED_FINGERPRINTS, fingerprints } from './agreement.ts';
import { accuracy, CORPORA, CORPUS_LANGUAGES, parseCorpus, score } from './corpus.ts';

describe.each(CORPUS_LANGUAGES)('the corpus in %s', (language) => {
  it('M00-12: holds at least 100 different annotated sentences', () => {
    const sentences = parseCorpus(CORPORA[language]).flatMap(({ text, spans }) =>
      spans.map(({ start, end }) => text.slice(start, end).trimEnd()),
    );
    expect(new Set(sentences).size).toBeGreaterThanOrEqual(100);
    expect(new Set(sentences).size).toBe(sentences.length);
  });

  it('M00-12: is split as annotated, legal prose in at least 98 % of its sentences', () => {
    const { rules, legal } = accuracy(language);
    // Rules and corpus are written together, so every miss is one or the other to correct.
    expect(rules.misses).toEqual([]);
    expect(legal.sentences).toBeGreaterThanOrEqual(50);
    expect(legal.correct / legal.sentences).toBeGreaterThanOrEqual(0.98);
  });
});

it('M00-12: the texts every engine must agree on have the committed fingerprints', () => {
  expect(fingerprints()).toEqual(EXPECTED_FINGERPRINTS);
});

describe('the corpus format', () => {
  it('M00-12: headings name the kind, blank lines separate passages, tokens stand for characters', () => {
    expect(parseCorpus('# law\n\nEins.\nZwei.{atom}\n\n# science\nDrei{nbsp}kg.\n')).toEqual([
      {
        kind: 'law',
        text: 'Eins. Zwei.\uFFFC',
        spans: [
          { start: 0, end: 6 },
          { start: 6, end: 12 },
        ],
      },
    ]);
    expect(parseCorpus('# science\n\nDrei{nbsp}kg.')[0]?.text).toBe('Drei\u00A0kg.');
    expect(() => parseCorpus('Eins.{fußnote}')).toThrow('{fußnote}');
  });

  it('M00-12: only sentences with exactly the annotated start and end count as correct', () => {
    const passages = parseCorpus('Eins.\nZwei.\nDrei.');
    const found = [
      { start: 0, end: 6 },
      { start: 6, end: 17 },
    ];
    expect(score(passages, () => found)).toEqual({
      sentences: 3,
      correct: 1,
      misses: ['Eins. |Zwei. Drei.'],
    });
  });
});
