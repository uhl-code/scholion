# Versioning: sentence ledger, variants, snapshots, provenance

Requirement: **version control for every sentence**, without asking the user to "commit" anything, across devices and sync tools, with clear origin of every piece of text.

Three layers work together:

| Layer | Granularity | Mechanism |
|---|---|---|
| CRDT history | every operation | Loro keeps the full operation history; any past state can be checked out |
| Sentence ledger | every sentence | Explicit records with identity, versions, variants, provenance |
| Snapshots and experiments | whole project | Named frontiers; forks |

## Sentence segmentation

Input: the plain text of one prose block, with inline atoms (citations, footnotes, math, cross-references) replaced by U+FFFC placeholders that remember their node IDs.

`sentenceSegmenter({ language, abbreviations })` in `packages/i18n/src/segmentation/` prepares a function from text to spans; prepare one per language and glossary and keep it. The spans follow each other without a gap and cover the whole text: each sentence carries the white space behind it, line breaks included, and only the empty text has none. A language tag no engine accepts ("de_DE", "x-private") gets the general rules instead of an error.

1. **Finding.** Every place where a sentence could end: behind `.`, `!`, `?`, `…` and `‽` with the closing marks, footnote markers and atoms directly behind them — a closing `»` or `”` also behind a space when its quotation is open ("« Oui. »") —, when white space follows (without white space only behind more than a full stop and in front of a capital: "kam.“Sie", not "Abs.1" or "example.org"), and at every line break. `Intl.Segmenter(contentLang, { granularity: 'sentence' })` adds the line breaks and the terminators of other scripts ("。", "؟", "।"). It does not decide about the terminators above, because each browser engine brings its own version of the Unicode data ([below](#one-segmentation-on-every-device-m00-12)).
2. **Judging.** Each place is a sentence end unless a rule says that the sentence goes on. The rules look at no more than 300 characters on either side, so the time grows with the length of the text and not faster (at worst about 11 µs per character on the cloud machine; ordinary prose under 1 µs). A line break always ends a sentence. General rules, in every language:
   - What follows starts in lower case ("“Why?” she asked."), unless it is a term like "pH" or "mRNA"; or punctuation follows.
   - The place is an enumerator in front of its sentence ("1.", "IV. 2.", "(2) a."), an omission ("[…]"), a parenthesis closed inside the sentence ("Der (leider!) Eigentümer"), or a quotation followed by its reference ("… vernichten.“ (S. 79).").
   - The full stop belongs to a single letter ("J. S. Bach", "h. M.", "a. A.", "S. 45") or to a reporter in a reference ("13 Pa. 631").
   - What holds no letter, number or atom is no sentence and stays with the one in front of it.
3. **Abbreviations** per language (`de.ts`, `en.ts`, `fr.ts`), written with or without spaces inside, plus the abbreviations from the project glossary that end in a full stop (one without is no obstacle: "BGB", "Mme", "n°"). Text and lists are compared in Unicode's composed form (NFC). An abbreviation is one of four kinds, because many can also stand at the end of a sentence:

   | Kind | Behaviour | Examples |
   |---|---|---|
   | `joins` | never ends a sentence | `z. B.`, `vgl.`, `Abs.`, `Nr.`, `Rn.`, `i. V. m.`; `e.g.`, `cf.`, `Fig.`; `art.`, `M.` |
   | `mayEnd` | goes on, unless the next word is capitalized only at the start of a sentence ("Der", "The", "Une") | `u. a.`, `Rspr.`, `Aufl.`; `et al.`, `Inc.`; `ibid.`; the glossary's |
   | `ends` | ends the sentence, unless what follows plainly continues it ("§§ 812 ff. BGB") | `usw.`, `ff.`, `m. w. N.`; `etc.`, `p.m.`; `J.-C.` |
   | `number` | an abbreviation only in front of a number, otherwise a word | `Art. 5`, `No. 7`, `3 oct. 1958` |

4. **German**, where ordinals carry a full stop and every noun a capital; in all four cases the sentence ends when a word follows that is capitalized only at the start of one ("Der", "Er"):
   - An ordinal goes on in front of a noun it counts or a month ("1. Strafsenat", "3. Mai"), behind an article or a preposition with one ("am 2. Verhandlungstag"), and inside a date or a series ("3. 5. 2012"). Otherwise the sentence ends: "§ 823. Rechtsfolge …", "stieg auf 6. 37 Proben …".
   - A roman numeral goes on ("Wilhelm II. Hohenzollern"). Its cost: "… unter Ludwig XIV. Frankreich war arm." stays one sentence.
   - An ellipsis goes on ("Er war krank … Ärzte kamen."), with the same cost.
   - A capital letter behind an article is a party, not an initial, unless a number follows: "die Strafbarkeit des T. Zueignungsabsicht …" ends, "auf der S. 45" goes on.

Languages without rules of their own get steps 1 and 2.

**Accuracy** is the share of hand-annotated sentences returned with exactly their start and end. The corpus is `fixtures/segmentation/` ([README](../../fixtures/segmentation/README.md)): at least 100 sentences per language since M00-12, at least 300 from M04-01 on, including legal and scientific text. Target: ≥ 98 % for German legal prose. The tests demand every annotated sentence, in Node and in each browser engine.

### One segmentation on every device (M00-12)

All devices of a user must find the same sentences, or the ledger would write versions nobody made. Compared in M00-12: Chromium 160 and Firefox 162 (both Unicode 17, like Node 26), and Playwright's WebKit 27.2.

- **`Intl.Segmenter` alone** finds 61 % of the annotated German sentences, 79 % of the English and 70 % of the French, in each engine. WebKit splits 763 of the 12,000 random texts described below differently, above all because it ends a sentence between "ff." and ";" (changed in Unicode 16). No engine ends a sentence in front of a number or an atom that a lower-case word follows ("The number rose to 6. 37 samples were lost.").
- **With the rules** all three find every annotated sentence and agree on all 12,000 random texts. `packages/i18n/src/testing/agreement.ts` makes these texts and holds their fingerprints, which Node and every engine must reproduce in the tests.
- **What still differs**: 106 code points (each up to U+31FFF tried in eight short texts around a full stop), when one stands directly at a sentence end — vowel signs, marks and full stops of rare scripts that Unicode 16 and 17 added or classified (U+0897, Garay, Tulu-Tigalari, Old Nubian), and the vertical forms U+FE12, U+FE15 and U+FE16. WebKit does not know them yet. Accepted: a sentence end there can move once, when the browser learns them.
- **Limits.** The corpus and the rules come from the same hand, so 100 % on it is no independent measure. On three German court decisions not used for the rules (about 690 sentences, checked by reading the doubtful places) an earlier state set 4 wrong ends, since corrected; three further texts (422 sentences) showed none. M04-01 measures again on the larger corpus. Playwright's WebKit is not the Safari of an iPad: on 2026-12-22 the page `/segmentation/` of the spike lab (removed in M00-16), which ran the same checks, found every annotated sentence on an iPad Air (Safari 27.2), but split about 22 of the 12,000 random texts differently. The cause: this Safari does not recognize a letter beyond U+FFFF when a regular expression looks back at it (`(?<!\p{L})`), so "𝑥z. B." was read as "z. B.". Emulating that in Node gave exactly the sentence ends of all 21 texts the iPad named. Such letters, digits and accents are therefore replaced by ones below U+FFFF before the rules judge a place, and a test keeps every rule from looking back at one; a second run on the iPad confirmed it the same day: all 12,000 texts are split alike. A Galaxy S21 FE (Brave 159) agreed on everything.

## Identity tracking

Each prose block has an ordered list of sentence IDs (`ledgerIndex[blockId]`); each sentence record stores a Loro cursor anchored at its first character.

A **commit** happens per block when: the caret leaves the sentence, the block is idle for 1.5 s, sentence-ending punctuation was typed and 500 ms passed, or a command (paste, AI apply, restore, sync import) touched the block. Commits run in idle time slices.

Algorithm for one block:

1. Segment the current text → `newSegs` (with offsets).
2. Resolve the cursors of the old sentence IDs to current offsets.
3. **Anchor pass**: assign an old ID to the new segment that contains its resolved anchor within the segment's first max(3, 10 %) characters; if several qualify, take the one with the highest text similarity.
4. **Similarity pass**: for unmatched segments and unmatched old IDs, compute similarity (word-bigram Jaccard combined with normalized Levenshtein on short texts) and align with an order-preserving dynamic programme; accept pairs ≥ 0.45.
5. **Split**: when one old sentence's text is largely contained in two consecutive new segments, the segment with the larger overlap keeps the ID; the other gets a new ID with `splitFrom`.
6. **Merge**: when two old sentences are largely contained in one new segment, it keeps the first ID; the other record becomes `merged` with `mergedInto` (its history stays visible).
7. Unmatched new segments get new IDs (provenance from the origin of the change); unmatched old IDs become `deleted` (restorable from "Deleted sentences").
8. Re-anchor: write a fresh cursor for every segment whose anchor is dead or does not sit at the segment's start; an anchor alive at its segment's start stays, so the ledger writes nothing it need not. Update `ledgerIndex`.
9. **Record versions**: for every matched ID whose normalized text differs from its latest version, append a version `{ t, text, content (ProseMirror slice JSON), src, dev, ref }`. A footnote belongs to its sentence: `content` holds its text, too, which the document keeps in a container of its own ([data-model.md](data-model.md#prose-in-loro)), and a change to it makes a version (how the ledger follows those containers: M04-02).

**Coalescing**: while the same person keeps typing in the same sentence, the latest version is replaced instead of appended until the version is *sealed* — when the caret leaves the sentence, after 10 s idle, at a snapshot, or when the origin changes. Whitespace-only differences never create versions.

Moving a paragraph (cut/paste within the project, drag) keeps block and sentence IDs.

### Anchors under undo, sync and trimming

Loro cursors stay resolvable as anchors on every device, through syncs, reloads and any edit ([ADR-0003](../decisions/0003-crdt-loro.md#sentence-anchors-m00-10d-passed-under-five-rules-for-the-command-layer), M00-10d). They follow a sentence back through undo and redo, and survive trimmed history, only when the command layer keeps six rules:

1. **Fresh cursors for the undo stack.** Just before a command, an undo or a redo, the command layer makes fresh cursors for the living anchors of the active sentences in the blocks concerned and hands them to the undo stack (`onPush`), which returns them moved (`onPop`). The ledger is the `Companion` of the command layer (M01-02b): it sees from the command's arguments which blocks are concerned and notes them in the value that goes with the step, which undo and redo show it again beforehand. Loro moves a cursor by the position at which it was made, so a stored anchor would come back in the wrong place; without carrying, an anchor into text that undo brings back points at the end of that text.
2. **Write back only for dead characters.** After an undo or redo, an anchor whose character at the time the step's cursors were made is dead now moves to where the step put its cursor, also when it was re-anchored since. An anchor whose character lives keeps it. Alive means that Loro reports it alive. (With a text container for each run, as `loro-prosemirror` had it, that was not enough, M00-11f; a section is one text that is never deleted.)
3. **Check the sentence's head.** A step also carries the first four code points of every anchored sentence; the anchor moves only to where they are again — where Loro put the cursor, or the nearest place within 16 code points either side (Loro, up to 1.21.4, misplaces a carried cursor by one for every character outside the BMP inserted in front of it since the step). Where they are not, the anchor stays dead and the similarity pass finds the sentence.
4. **Re-anchor before trimming.** ADR-0003 allows shallow snapshots should history grow too large, but no spec uses them yet; compaction ([storage-sync.md](storage-sync.md)) only replaces update files with a snapshot. Before any shallow snapshot — one without the history before its frontier — every dead anchor is re-anchored at its former place, and so is every other cursor the project stores, such as comment anchors: a shallow snapshot cannot resolve a cursor on a character deleted before its frontier, and Loro before 1.21.0 could panic on one.
5. **Set the origin before every write.** Every write of the ledger sets its commit origin just before it writes and commits explicitly afterwards ([data-model.md](data-model.md#commands)): resolving a dead anchor commits what is pending, and a write committed without the ledger's origin would become an undo step of its own.
6. **Carry anchors where words are taken out and put in again,** because new characters have no anchors: cut and paste within the project, a moved paragraph, merged cells, a restored version. The command gives the sentences theirs at the new place. Everything else the binding writes — typing, Enter, joining, a citation in front of a sentence — leaves the other characters alone, and Loro's cursors with them ([ADR-0004](../decisions/0004-editor-prosemirror.md#spike-results-m00-11k-a-section-of-prose-as-one-loro-text), M00-11k). An anchor whose character the author deleted is dead and says nothing in the anchor pass, or the next sentence would inherit it.

Resolving a living anchor costs about 10 µs, a dead one about 500 µs (Loro replays history for it), so step 8 re-anchors dead anchors at the block's next commit.

## Variants

- A variant is an alternative text for a sentence (or a whole paragraph — then stored on the paragraph's first sentence with `scope: 'paragraph'`).
- Creating a variant (Mod+Alt+V) duplicates the current text into a variant and lets the user edit it in place; Alt+[ / Alt+] switch the active text; the margin shows "2 variants".
- Switching writes the chosen text into the document (origin `variant`) and keeps the others in the record; exports always use the active text.
- A side-by-side compare shows all variants with word-level differences.

## Restore

Restoring a version replaces the sentence text with the stored content, the text of its footnotes included (origin `restored`). It is a normal, undoable edit and itself becomes the newest version.

## Provenance

Every version carries its origin:

| Origin | Meaning |
|---|---|
| `typed` | written by the user in Scholion |
| `pasted` | pasted from outside (or copied within the project) |
| `imported` | from an imported file |
| `ai` | accepted from an AI change set (also MCP) |
| `external` | edited in the project folder by another program and accepted |
| `restored` | restored from history |
| `variant` | activated variant |
| `template` | inserted by a template or generated skeleton |

The sentence's displayed origin is the origin of its latest substantive version; an AI sentence the user later edits shows "AI-suggested, edited". The heat-map view tints sentences by origin (pattern + colour, accessible).

The AI-use disclosure (VER-09) counts sentences and characters by origin, lists AI interactions from `aiLog` (role, scope, date, client), and drafts a statement the user can edit. It never claims precision it does not have: text copied manually from a chat into the editor without the review flow is `pasted`, and the statement says so.

## Snapshots ("Fassungen")

- Manual: Mod+S → "Name snapshot", or History → New snapshot.
- Automatic: once per day at the first edit, before imports, before applying a change set, before migrations.
- A snapshot stores the document frontiers (cheap). Compare renders both states as Scholion Markdown per section and shows a word-level diff (diff-match-patch), side by side or inline.
- Restore creates a new state equal to the snapshot (history is never rewritten).

## Experiments

An experiment forks the document (Loro fork). The UI shows a persistent banner "Experiment: <name>". **Adopt** imports the fork's changes into the main document; **Discard** deletes the fork. Experiments are listed in History.

## Retention

Everything is kept by default. Optional thinning (Settings → History): after 90 days keep one version per sentence per day. Snapshots are never thinned automatically.

## Tests

Property-based tests (fast-check) with random edit scripts (insert, delete, replace, split, merge, move, paste, undo, concurrent edits from two peers):

1. Every current sentence has exactly one active record; IDs are unique.
2. For every active record, the latest version equals the current sentence text.
3. Versions are append-only except coalescing within an unsealed window.
4. `restore(v)` makes the current text equal `v.text`.
5. After merging two peers' concurrent edits, invariants 1–2 hold on both peers and both converge.

Performance: a commit for a 1,000-sentence section takes < 5 ms on a mid-range laptop; a full re-segmentation of a 100,000-word project < 1 s (only needed after migrations).
