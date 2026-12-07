import { describe, expect, it } from 'vitest';
import { canonicalJson, documentStats } from './json.ts';

describe('the canonical form', () => {
  it('M00-10 sorts keys at every depth and writes bytes as hex', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: new Uint8Array([0, 255]) }] })).toBe(
      '{"a":[{"c":{"$bytes":"00ff"},"d":2}],"b":1}',
    );
    expect(canonicalJson({ x: 1, y: 2 })).toBe(canonicalJson({ y: 2, x: 1 }));
  });
});

describe('the counts of a document', () => {
  const paragraph = (...children: unknown[]): unknown => ({
    nodeName: 'paragraph',
    attributes: { id: 'par-00000000' },
    children,
  });
  const json = {
    outline: [
      { meta: { id: 'trash' }, children: [] },
      {
        meta: { id: 'sec-00000001', title: 'Erster Teil', keyStatement: 'Kern.' },
        children: [{ meta: { id: 'sec-00000002', title: 'A', keyStatement: '' }, children: [] }],
      },
    ],
    'prose:sec-00000001': {
      nodeName: 'doc',
      attributes: {},
      children: [
        paragraph(
          'Die Frage ist offen. ',
          { nodeName: 'footnote', attributes: {}, children: [paragraph('Vgl. BGH. ')] },
          'Sie bleibt. ',
          { nodeName: 'citation', attributes: { sourceId: 'src-1' }, children: [] },
        ),
        { nodeName: 'math_display', attributes: { latex: 'x' }, children: [] },
      ],
    },
    'sketch:sec-00000001': {
      nodeName: 'doc',
      attributes: {},
      children: [{ nodeName: 'block', attributes: {}, children: [paragraph('Eine These. ')] }],
    },
    'note:nte-00000001': { nodeName: 'doc', attributes: {}, children: [paragraph('Notiz hier. ')] },
    ledger: {
      'snt-1': { status: 'active', versions: [{}, {}] },
      'snt-2': { status: 'deleted', versions: [{}] },
    },
    sources: { 'src-1': {} },
    excerpts: { 'exc-1': { text: 'Ein Zitat.', comment: 'gut' } },
    notes: { 'nte-00000001': {} },
    comments: { 'cmt-1': { text: 'Prüfen.' } },
    inbox: [{ text: 'Später lesen.' }],
  };

  it('M00-10 tells body text, footnotes and sketch apart and counts the records', () => {
    expect(documentStats(json)).toEqual({
      sections: 2,
      words: { prose: 6, footnotes: 2, sketch: 2, other: 3 + 1 + 2 + 2 + 1 + 1 + 2 },
      paragraphs: 1,
      footnotes: 1,
      citations: 1,
      formulas: 1,
      sketchBlocks: 1,
      sentences: { active: 1, deleted: 1, versions: 3 },
      sources: 1,
      excerpts: 1,
      notes: 1,
      comments: 1,
      inbox: 1,
    });
  });

  it('M00-10 counts nothing in an empty document', () => {
    expect(documentStats({})).toMatchObject({ sections: 0, paragraphs: 0, inbox: 0 });
  });
});
