import { describe, expect, it, vi } from 'vitest';
import { ATOM, sentenceSegmenter, type SegmentationOptions } from './index.ts';

/** The sentences, without the white space each one carries at its end. */
const split = (text: string, options: SegmentationOptions | string): string[] =>
  sentenceSegmenter(typeof options === 'string' ? { language: options } : options)(text).map(
    ({ start, end }) => text.slice(start, end).trimEnd(),
  );
const german = sentenceSegmenter({ language: 'de' });

/** Written with "|" where a sentence ends. */
const expectSentences = (marked: string, options: SegmentationOptions | string): void => {
  const sentences = marked.split('|');
  expect(split(sentences.join(' '), options)).toEqual(sentences);
};

describe('German', () => {
  it.each([
    'Die h. M. verlangt nach § 242 Abs. 1 S. 1 StGB z. B. Zueignungsabsicht.|Das überzeugt.',
    'Vgl. BGHSt 7, 252 (254).|Anders die Lit. und Teile der Rspr. in Bd. 3.',
    'Der 1. Strafsenat entschied am 3. Mai 2012.|Der 2. Senat folgte ihm am 4. 5. 2013.',
    'Es gelten die §§ 812 ff. BGB.|Dazu Rn. 12 ff.|Der Anspruch besteht.',
    'Fraglich ist die Strafbarkeit des T.|Er könnte einen Diebstahl begangen haben.',
    'J. S. Bach starb im 18. Jh.|Danach geriet er in Vergessenheit.',
    'Das steht auf der S. 45 des Urteils.|Im S. 1 des Abs. 2 steht es nicht.',
    'Die Zahl stieg auf 6.|37 Proben fehlten.|Am 3. 5. 2012 waren es am 2. 100 Proben.',
    'Kaiser Wilhelm II. Hohenzollern dankte ab.|Unter Ludwig XIV. war das anders.',
    '(2) a. Der Versuch ist strafbar.|IV. 2. Die Tat ist vollendet.|1.) Der Tatbestand fehlt.',
    'Er war krank … Ärzte kamen.|Er schwieg …|Dann ging er.',
  ])('M00-12: %s', (marked) => {
    expectSentences(marked, 'de');
  });

  it('M00-12: an abbreviation is found also when the text writes its umlauts as two characters', () => {
    const decomposed = 'Es fehlen Geräte o. Ä.|Für alle gilt u. a. Übung.|Das genügt.'.normalize(
      'NFD',
    );
    expectSentences(decomposed, 'de');
  });
});

describe('English and French', () => {
  it('M00-12: abbreviations do not end a sentence, and "etc." may', () => {
    expectSentences('See Smith et al. (2019), Fig. 3, i.e. the plot.|It shows a trend.', 'en');
    expectSentences('Bring pens, paper, etc.|The exam starts at 9 a.m.|Do not be late.', 'en');
    expectSentences('Cf. art. 4, p. 12, de M. Dupont.|La liberté consiste à tout faire.', 'fr');
  });

  it('M00-12: French quotation marks stay with their sentence, spaces included', () => {
    expectSentences('Il dit : « Oui. »|Elle partit.', 'fr');
  });
});

describe('every language', () => {
  it('M00-12: a sentence may start with a number or an atom in front of a lower-case word', () => {
    // No engine ends a sentence at these places by itself.
    expectSentences('The number rose to 6.|37 samples were lost.', 'en');
    expectSentences(`Das ist die Formel.|${ATOM} beschreibt den Fall.`, 'de');
  });

  it('M00-12: a quotation, what introduces it and what follows it in lower case are one sentence', () => {
    expectSentences('“Why?” she asked.|“Because.”|He left.', 'en');
    expectSentences('„Warum?“, fragte sie.|Er schwieg.', 'de');
  });

  it('M00-12: footnotes, citations and closing marks behind the full stop stay with the sentence', () => {
    const text = `So die Ansicht.${ATOM} Anders „die Lehre.“${ATOM}${ATOM} Das ist (noch) streitig.¹ Und nun?`;
    expect(split(text, 'de')).toEqual([
      `So die Ansicht.${ATOM}`,
      `Anders „die Lehre.“${ATOM}${ATOM}`,
      'Das ist (noch) streitig.¹',
      'Und nun?',
    ]);
  });

  it('M00-12: a line break ends a sentence, also behind an abbreviation', () => {
    expect(split('Eine Zeile\nZwei, z. B.\nDrei', 'de')).toEqual([
      'Eine Zeile',
      'Zwei, z. B.',
      'Drei',
    ]);
  });

  it('M00-12: abbreviations from the glossary join, with or without spaces, unless a sentence plainly starts', () => {
    const marked = 'Nach stRspr. Des BGH gilt das.';
    expect(split(marked, 'en')).toHaveLength(2);
    expect(split(marked, { language: 'en', abbreviations: ['stRspr.'] })).toEqual([marked]);
    const spaced = 'Er rügt die Verletzung des r. Geh. Gehör fand er nicht.';
    expect(split(spaced, 'de')).toHaveLength(2);
    expect(split(spaced, { language: 'de', abbreviations: ['r.Geh.'] })).toEqual([spaced]);
    expectSentences('Das ist stRspr.|Dagegen wendet er sich.', {
      language: 'de',
      abbreviations: ['stRspr.'],
    });
  });

  it('M00-12: a language without rules gets the general ones and the terminators of its script', () => {
    expect(split('これは文です。次の文です。', 'ja')).toEqual(['これは文です。', '次の文です。']);
    expectSentences('Prima frase.|Seconda frase!|E la terza?', 'it');
    expectSentences('Si veda p. 12 del testo.|J. Rossi lo dice.', 'it');
    expectSentences('Vedi art. 5 della legge.|È chiaro.', {
      language: 'it',
      abbreviations: ['art.'],
    });
  });

  it('M00-12: a language tag with region or script uses the rules of its language', () => {
    expectSentences('Vgl. Abs. 1.|Das genügt.', 'de-CH-1996');
  });

  it.each(['', 'de_DE', 'x-private', 'zh-cmn', 'constructor'])(
    'M00-12: the unusable language tag "%s" gets the general rules instead of an error',
    (language) => {
      expectSentences('One sentence.|J. Smith wrote another.', language);
    },
  );

  it('M00-12: an empty block has no sentence; one without words or a full stop has one', () => {
    expect(german('')).toEqual([]);
    expect(split('Überschrift ohne Punkt', 'de')).toEqual(['Überschrift ohne Punkt']);
    expect(german(' … ')).toEqual([{ start: 0, end: 3 }]);
  });

  it.each([
    ['enumerators', 'I. '.repeat(2000)],
    ['brackets', '. ) a. '.repeat(2000)],
    ['line breaks inside a quotation', `«a.${'\n'.repeat(200_000)}» `],
    // Node's expressions run out of stack between 8 and 9 million.
    ['full stops', `a${'.'.repeat(9_000_000)} `],
  ])(
    'M00-12: a very long run of %s neither stops the app nor hides what follows',
    { timeout: 20_000 },
    (_what, run) => {
      // The time grows with the text and CI's machines are up to ten times slower than a laptop.
      // Regular expressions tried every way to match these, or ran out of stack.
      const text = `${run}Der Anspruch besteht. Die Klage ist zulässig.`;
      expect(german(text).at(-1)).toEqual({ start: text.length - 23, end: text.length });
    },
  );

  it('M00-12: no rule looks back at a letter beyond U+FFFF, which Safari does not see', () => {
    const exec = vi.spyOn(RegExp.prototype, 'exec');
    const text = 'Es gilt 𝑥z. B. für 𝑥p. 3 und 𝐀𝑥[…] so 𝟏. Senat. 𝑥 (𝑥.) Sie 𝑥. T kam.';
    const found = german(text).map(({ start, end }) => text.slice(start, end));
    const lookedBack = exec.mock.calls.filter((_call, index) =>
      /\(\?<[!=].*\\p\{/u.test(String(exec.mock.contexts[index])),
    );
    exec.mockRestore();

    expect(found.join('')).toBe(text);
    expect(lookedBack.length).toBeGreaterThan(0);
    expect(lookedBack.filter(([left]) => /[\u{10000}-\u{10FFFF}]/u.test(left))).toEqual([]);
  });

  it('M00-12: a glossary abbreviation may hold a letter beyond U+FFFF', () => {
    const text = 'Das 𝑥ab. Haus steht.';
    expect(sentenceSegmenter({ language: 'de' })(text)).toHaveLength(2);
    expect(sentenceSegmenter({ language: 'de', abbreviations: ['𝑥ab.'] })(text)).toHaveLength(1);
  });

  it('M00-12: each sentence carries the white space behind it', () => {
    expect(german(' Eins.  Zwei. ')).toEqual([
      { start: 0, end: 8 },
      { start: 8, end: 14 },
    ]);
    expect(german('Eins\n\n  Zwei.\n Drei')).toEqual([
      { start: 0, end: 8 },
      { start: 8, end: 15 },
      { start: 15, end: 19 },
    ]);
  });
});
