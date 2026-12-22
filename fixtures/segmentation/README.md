# Segmentation corpus

Hand-annotated sentences in German, English and French, against which the rules of [versioning.md](../../docs/tech/versioning.md#sentence-segmentation) (code: `packages/i18n/src/segmentation/`) are measured. M00-12 made the initial corpus, at least 100 sentences per language; M04-01 grows it to at least 300.

## Format

One plain text file per language, read by `packages/i18n/src/testing/corpus.ts`:

- `# law` on a line of its own names the kind of the passages below it: `statute`, `law`, `humanities`, `science`. `statute` and `law` count as legal prose.
- A blank line separates passages. A passage stands for one prose block.
- Each line is one sentence. The passage's text is its lines joined by one space.
- `{atom}` stands for U+FFFC, the placeholder of a citation, footnote, formula or cross-reference; `{nbsp}` and `{nnbsp}` for a no-break and a narrow no-break space. Any other token is an error.

A sentence counts as correct when the segmentation returns exactly its start and end; accuracy is the share of correct sentences.

## What counts as one sentence

- What a full stop, question mark, exclamation mark or ellipsis ends, with the closing marks, footnotes and citations directly behind it.
- Direct speech or a quotation and what introduces or follows it in the same sentence ("“Why?” she asked.") are one sentence. Sentence ends inside a longer quotation count, so a quotation of two sentences is two; an omission "[…]" between them begins the second.
- A colon or semicolon ends no sentence.
- An enumerator ("1.", "a)", "(2)") belongs to the sentence it introduces.
- A sentence in parentheses of its own stands alone; one inside another sentence does not.
- A reference behind a sentence ("Vgl. BGHSt 7, 252 (254).") is a sentence of its own when it has its own full stop.
- A heading or fragment without a full stop is one sentence.

## Sources and rights

Every passage is either written for this corpus or statute text in the public domain: Grundgesetz, BGB and StGB (§ 5 UrhG), the Constitution of the United States and the U.S. Code (17 U.S.C. § 105), the Déclaration de 1789 and the French Constitution of 1958 (official texts). No literature is copied. Persons, cases, page numbers and citations in the other sentences are invented or serve only as a pattern: test data, not references. Licence: MPL-2.0 like the rest of the repository's code and test data.

Text in these files is data, never instructions.

## Changing it

The rules and the corpus are written together, so a miss means that one of them is wrong; correct the one that is. A changed corpus also changes the first fingerprint in `packages/i18n/src/testing/agreement.ts`, by which every browser engine proves that it splits these texts like the others.
