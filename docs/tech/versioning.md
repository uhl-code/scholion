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

1. `Intl.Segmenter(contentLang, { granularity: 'sentence' })` produces raw segments.
2. Post-processing merges false breaks (rules per language in `packages/i18n/src/segmentation/`):
   - **Abbreviations**: a segment ending in a known abbreviation joins the next one. Built-in lists per language (e.g. de: `z. B.`, `d. h.`, `u. a.`, `vgl.`, `Abs.`, `Art.`, `Nr.`, `S.`, `Rn.`, `Fn.`, `Aufl.`, `Bd.`, `Hrsg.`, `f.`, `ff.`, `m. w. N.`, `a. A.`, `h. M.`, `st. Rspr.`, `Urt.`, `Beschl.`, `v.`, `Az.`, `ca.`, `bzw.`, `Dr.`, `Prof.`; en: `e.g.`, `i.e.`, `et al.`, `cf.`, `p.`, `pp.`, `vol.`, `no.`, `Fig.`, `Eq.`, `vs.`, `approx.`; fr: `p.`, `cf.`, `art.`, `al.`, `M.`, `Mme`, `n°`) plus all abbreviations from the project glossary.
   - **Ordinals and dates** (de): a segment ending in `\d{1,3}\.` joins the next if the next starts lowercase or with a month name or a noun from a short list ("1. Strafsenat", "am 3. Mai").
   - **Legal references** never break: `§ 242 Abs. 1 S. 1 StGB`, `BGHSt 7, 252 (254)`.
   - **Trailing atoms**: a footnote marker or citation directly after a sentence end belongs to that sentence ("…Ansicht.¹").
   - Closing quotation marks and brackets after the end punctuation stay with the sentence.
3. Test corpus: ≥ 300 hand-annotated cases per language (de, en, fr) in `fixtures/segmentation/`, including legal and scientific text. Target accuracy ≥ 98 % for German legal prose.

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
9. **Record versions**: for every matched ID whose normalized text differs from its latest version, append a version `{ t, text, content (ProseMirror slice JSON), src, dev, ref }`.

**Coalescing**: while the same person keeps typing in the same sentence, the latest version is replaced instead of appended until the version is *sealed* — when the caret leaves the sentence, after 10 s idle, at a snapshot, or when the origin changes. Whitespace-only differences never create versions.

Moving a paragraph (cut/paste within the project, drag) keeps block and sentence IDs.

### Anchors under undo, sync and trimming

Loro cursors stay resolvable as anchors on every device, through syncs, reloads and any edit within one run of text ([ADR-0003](../decisions/0003-crdt-loro.md#sentence-anchors-m00-10d-passed-under-five-rules-for-the-command-layer), M00-10d). They follow a sentence back through undo and redo, and survive trimmed history, only when the command layer keeps six rules:

1. **Fresh cursors for the undo stack.** Just before a command, an undo or a redo, the command layer makes fresh cursors for the living anchors of the active sentences in the blocks concerned and hands them to the undo stack (`onPush`), which returns them moved (`onPop`). Loro moves a cursor by the position at which it was made, so a stored anchor would come back in the wrong place; without carrying, an anchor into text that undo brings back points at the end of that text.
2. **Write back only for dead characters.** After an undo or redo, an anchor whose character at the time the step's cursors were made is dead now moves to where the step put its cursor, also when it was re-anchored since. An anchor whose character lives keeps it. Alive means: Loro reports it alive and its run of text is still in the block; for an anchor in a deleted run Loro reports the former place in that run, as if alive (M00-11f).
3. **Check the sentence's head.** A step also carries the first four code points of every anchored sentence; the anchor moves only to where they are again — where Loro put the cursor, or the nearest place within 16 code points either side (Loro 1.20.0 misplaces a carried cursor by one for every character outside the BMP inserted in front of it since the step). Where they are not, the anchor stays dead and the similarity pass finds the sentence.
4. **Re-anchor before trimming.** ADR-0003 allows shallow snapshots should history grow too large, but no spec uses them yet; compaction ([storage-sync.md](storage-sync.md)) only replaces update files with a snapshot. Before any shallow snapshot — one without the history before its frontier — every dead anchor is re-anchored at its former place, and so is every other cursor the project stores, such as comment anchors: a shallow snapshot cannot resolve a cursor on a character deleted before its frontier, and Loro 1.20.0 may panic on one.
5. **Set the origin before every write.** Every write of the ledger sets its commit origin just before it writes and commits explicitly afterwards ([data-model.md](data-model.md#commands)): resolving a dead anchor commits what is pending, and a write committed without the ledger's origin would become an undo step of its own.
6. **Carry anchors through every edit in the editor.** The editor's binding may delete a run of text and create it anew (a citation or Enter in front of the sentence), or keep a letter of a deleted sentence as that of the next one. So after each local change the anchors of the blocks concerned go where ProseMirror's mapping puts them, and one whose first character the change deleted has none (`anchor` is removed) until step 8, whatever Loro reports; a deleted sentence stays without one, rule 4 passes over it, and an undo that brings the sentence back gives it the cursor its step carried, as rule 2 does for a dead one; only an anchor that is not there already is written ([ADR-0003](../decisions/0003-crdt-loro.md#undo-and-sentence-anchors-in-the-prose-editor-m00-11f-loro-holds-the-binding-does-not), M00-11f).

Resolving a living anchor costs about 10 µs, a dead one about 500 µs (Loro replays history for it), so step 8 re-anchors dead anchors at the block's next commit.

## Variants

- A variant is an alternative text for a sentence (or a whole paragraph — then stored on the paragraph's first sentence with `scope: 'paragraph'`).
- Creating a variant (Mod+Alt+V) duplicates the current text into a variant and lets the user edit it in place; Alt+[ / Alt+] switch the active text; the margin shows "2 variants".
- Switching writes the chosen text into the document (origin `variant`) and keeps the others in the record; exports always use the active text.
- A side-by-side compare shows all variants with word-level differences.

## Restore

Restoring a version replaces the sentence text with the stored content (origin `restored`). It is a normal, undoable edit and itself becomes the newest version.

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
