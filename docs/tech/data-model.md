# Data model

The canonical state of a project is **one Loro document** (CRDT). Everything a user creates lives in it, except binary attachments (PDFs, images), which are files referenced by hash. Human- and AI-readable files are a *mirror* of this document ([vault-format.md](vault-format.md)); they are never the source of truth.

## Identifiers

- Format: `<prefix>-<8 characters>` using lowercase Crockford base32 (`0123456789abcdefghjkmnpqrstvwxyz`), e.g. `blk-7hk2mn9q`. Generated with `crypto.getRandomValues`, which the app hands to `packages/core`; uniqueness checked within the project.
- IDs are stable forever: moving, renaming, splitting or exporting never changes an ID.
- Prefixes:

| Prefix | Kind | Prefix | Kind |
|---|---|---|---|
| `prj` | project | `deb` | debate |
| `sec` | section | `pos` | position |
| `blk` | sketch block | `arg` | argument |
| `par` | prose block (paragraph, list item, quote …) | `drv` | derivation |
| `snt` | sentence (ledger) | `stp` | derivation step |
| `fnt` | footnote | `asm` | assumption |
| `src` | source | `rec` | argument reconstruction |
| `exc` | excerpt | `brd` | board |
| `nte` | note | `crd` | board card |
| `trm` | term | `edg` | board edge |
| `cmt` | comment | `fig` / `tbl` / `eqn` / `thm` | figure / table / equation / theorem |
| `snp` | snapshot | `var` | variant |
| `chg` | change set | `atc` | attachment |
| `tsn` | text snippet | | |

## Peers, devices and tabs

- Each installation has a `deviceId` (random, persistent) and a user-editable device label.
- Each editing session gets a fresh random Loro peer ID of 63 bits (never reused), as Loro requires unique peers for concurrent editors and keeps the highest number of 64 bits for itself.
- Only one window per device writes a given project, and only while it is in front: the Web Locks API grants the write lock; the others follow through BroadcastChannel. One that is visible next to the writer shows "Open in another window — switch here?" ([One window writes](storage-sync.md#one-window-writes)).

## Document layout

```
LoroDoc
├── meta            LoroMap   formatVersion, projectId, title, createdAt, contentLang,
│                             packIds[], settings (LoroMap), trashRootId, nurseryRootId,
│                             unsortedRootId
├── brief           LoroMap   question (LoroText), thesis (LoroText), audience, scope (LoroText),
│                             deadline, wordLimit, wordLimitCountsFootnotes, pageLimit,
│                             citationStyleId, templateId, numberingScheme
├── outline         LoroTree  nodes = sections (see below); two hidden roots: the trash node holds
│                             deleted sections, the nursery node new and withdrawn ones (invariant 6)
├── sketch          LoroTree  the sketch blocks of all sections (see below), under one node per
│                             section and one for blocks not yet placed in a section
├── prose:<secId>   LoroText  the prose of a section, one text with marks (see below)
├── footnote:<fntId> LoroText the text of a footnote, formatted like prose, in one line
├── notes           LoroMap   noteId → { id, title (LoroText), kind, tags (LoroList), createdAt }
├── note:<nteId>    LoroText  the text of a note, in the form of prose
├── sources         LoroMap   srcId → Source
├── excerpts        LoroMap   excId → Excerpt
├── debates         LoroMap   debId → Debate
├── derivations     LoroMap   drvId → Derivation
├── reconstructions LoroMap   recId → ArgumentReconstruction
├── boards          LoroMap   brdId → Board
├── terms           LoroMap   trmId → Term
├── inbox           LoroMovableList  InboxItem (kind: inbox | parking)
├── ledger          LoroMap   sntId → SentenceRecord
├── ledgerIndex     LoroMap   blockId → LoroList<sntId> (current order)
├── comments        LoroMap   cmtId → Comment
├── snapshots       LoroMap   snpId → Snapshot
├── changeSets      LoroMap   chgId → ChangeSet
├── sessions        LoroList  FocusSession
├── aiLog           LoroList  AiInteraction
├── snippets        LoroMap   tsnId → { id, name, body (with {placeholders}), lang, origin: own | pack }
└── attachments     LoroMap   sha256 → { path, mime, size, addedAt }
```

**Device-local state** never enters the document and is never synced: interface preferences (theme, text size, density, shortcuts), workspace memory per project (view, panes, scroll and caret, collapsed sections, inspector tab), navigation history, recent projects and the personal snippet library (snippets the user made available in all projects; exportable as a file). It lives in IndexedDB of the origin or the desktop app's settings file and can be reset in settings. An exception: the chosen language of the interface lives in `localStorage`, because it must be known before the first text appears ([i18n.md](i18n.md#ui-translation)). Another one: which data file is being loaded, because that has to be written down without waiting ([storage-sync.md](storage-sync.md#files-over-which-loro-fails)).

Rich text that users edit inside structured objects (debate theses, derivation steps, excerpts) is stored as `LoroText` with marks. Sketch, prose and notes have a form of their own, described next; a binding of our own carries them into the editor and back ([ADR-0004](../decisions/0004-editor-prosemirror.md#decided-in-m00-11j)).

A container that is created on first use under a key another peer may also use, such as a `ledgerIndex` list for a block, is a mergeable container (`ensureMergeableList` and its siblings on `LoroMap`): two peers creating an ordinary child container under the same key concurrently each make one, and the map keeps only one of them, which hides the other's entries. Loro deprecated `getOrCreateContainer` for this reason (found in M00-10).

A field that holds a text is made with the object it belongs to, in a commit the undo stack leaves out, and not with its first word. Undoing that word would otherwise take the whole field away, mergeable or not, with what another device has written into it meanwhile (found by the property of M01-01a). Where such a field is missing, which only another program leaves, it is made in a commit of that kind before the author writes.

## Meta and brief

Both are maps of single fields (`packages/core/src/schema/`, M01-01). What is missing, `null` or an empty text has its default, and a field the author empties is taken out.

| `meta` | Form | Default |
|---|---|---|
| `formatVersion` | whole number from 1 on | none: without it nothing is opened |
| `projectId` | `prj-…` | none |
| `title` | text; of two devices the later change wins | empty |
| `createdAt` | ISO 8601 in UTC | none |
| `contentLang` | BCP 47 tag that `Intl` takes, with language, script, region and variants only | `und` |
| `packIds` | mergeable LoroList of names, so that two devices can switch on packs at the same time; each counts once, 50 at most; whoever reads looks at 1,000 entries | none |
| `settings` | mergeable LoroMap, made with the first setting; every setting brings its form with the task that adds it | – |
| `trashRootId`, `nurseryRootId`, `unsortedRootId` | Loro's ID of a tree node, `<counter>@<peer>` | none |

| `brief` | Form | Default |
|---|---|---|
| `question`, `thesis`, `scope` | mergeable LoroText, made with the project | empty |
| `audience` | text | none |
| `deadline` | a day, `2027-03-15` | none |
| `wordLimit`, `pageLimit` | whole number from 1 on | none |
| `wordLimitCountsFootnotes` | yes or no | yes |
| `citationStyleId`, `templateId`, `numberingScheme` | name | none |

- A **name** of something that comes with the app or a pack has small letters, digits and single hyphens, at most 100, and is no name that Windows keeps for devices and not `constructor`: it may become part of a file name or a key. No other value is longer than 10,000 characters.
- **One place opens every document:** `createProject` and `openProject` in `packages/core` (`@scholion/core/document`) configure the marks and set the peer before anything reads or writes. What was written in a higher `formatVersion`, or does not say in which, is not opened, and neither is a snapshot without its history; the bytes stay as they are.
- **What another device wrote is checked field by field.** One with something else in it is read as its default and named as unreadable, so that the app can show it as unknown; it stays in the document until the author changes it. Reading writes nothing. Fields this version does not know stay, too. Where a text belongs, plain words that another program wrote are shown; with the author's next change there they go into a text, in front of what one that they covered had said. If two devices do so at the same time, the words stand there twice, which is better than losing them. Something else in such a place, which a newer version may understand, stays, and nobody writes there.

## The outline in Loro

The tree `outline` (`packages/core/src/document/outline*.ts`, M01-01a). A node is a section, with its data as in [Entities](#entities), or one of the two hidden nodes: these have `kind: 'trash'` or `kind: 'nursery'` and no ID of a section. `meta` names the one of each kind that new sections go under.

- **Anything can stand there,** since other devices and programs write into the tree, and no section may be lost for that. A node with neither ID nor title is a section all the same, and so is one that says it is the trash but has words in it. If there are two trash nodes, or one stands inside a section, whatever is under them is deleted. Missing ones are made, and misplaced ones put back to the top, in a commit the undo stack leaves out, before every command that creates or deletes a section, because a change from elsewhere can do the damage at any time; undoing their birth would take away what other devices have put there. Sections are found without recursion, so that their depth does not matter.
- **An ID that is missing, wrong or there twice:** of several sections with the same ID the oldest keeps it, by Lamport time, then peer and counter of the node's birth, so that an honest copy never takes over what is stored under a section's ID. A forged one can, because a change says itself how old it is; whoever may write into the document could just as well swap the IDs themselves. What the app stored is then still in the history (VER). The others show under a stand-in that is computed from the node, the same on every device (the next one, if a faulty or hostile program has taken it), and stored ahead of the author's next change to the section, in a commit the undo stack leaves out (`repairSection`).
- **Values are checked field by field** as in [Meta and brief](#meta-and-brief). Without a readable `born` a withdrawn section counts as changed, so that the trash shows it, and its sections go to the top.
- **The commands** (M01-02a) refuse a section that another device has deleted or withdrawn meanwhile, also as the place for another one. Restoring one that is already back leaves it where it is.
- **Sort keys have two random bytes** (`enableFractionalIndex(2)`, for the trees `outline` and `sketch`, set on every document that is opened, because Loro does not store it). Without them, nodes that two devices insert at the same place get the same key; whoever then inserts something between them makes Loro move one of them as well, and that move can win over another device's, so that a section jumps back (found in M01-01a, unit test). For 1,000 nodes they cost about 8 KB in a snapshot, and 14 KB where each was born elsewhere and then moved, as sections are.
- **Which sections are collapsed** is a matter of the device and its workspace memory (APP-16), not of the document.

## Sketches in Loro

Tried in M00-11l, decided in M00-11j ([ADR-0004](../decisions/0004-editor-prosemirror.md#spike-results-m00-11l-a-sketch-as-a-loro-tree)). Every block is a node of the tree `sketch` (`packages/core/src/document/sketch*.ts`, M01-01b), so that indenting, moving and dragging into another section are moves, which Loro merges with what another device types into the block.

```
sketch
├── { section: 'sec-…' }           one node per section, made in the commit of the section's birth;
│   │                              the section's data names it in `sketch`
│   └── { id: 'blk-…', text: LoroText, type?, checked?, collapsed?, derivedTo?, gone? }
│       └── …                      the blocks below it
└── { }                            blocks not yet placed in a section (`meta.unsortedRootId`)
```

- What is missing has its default: `type` *thought*, not checked, not collapsed. A field that was set once stays, also with its default, so that two devices that set it at the same time agree. An `embed` also has its `ref`, an `ink` block its path.
- **No device deletes a block's node.** A block the author takes away is emptied and marked `gone`, with the blocks that are shown in it. It is hidden only while it has neither text nor blocks to show, so that what another device typed into it or put under it comes to light where the block was. A new block is born `gone`, in a commit the undo stack leaves out, and shown by the author's own change. The nodes of such blocks stay for good ([What is deleted](#what-is-deleted)).
- **An ID that is missing, wrong or there twice** in the whole project is replaced as in the outline: the oldest block keeps it, the others show under a stand-in, which is stored ahead of the author's next change to the block (`repairBlock`). While a sketch is open in the editor, a block keeps the ID it has on this device (M01-06a). To know all IDs, one has to look at every block, so whoever works in a sketch keeps them (`blockIds`) instead of computing them at every key.
- **The text** is read as runs of words with the same formatting: `bold`, `italic`, `underline`, `strike`, `code`, `highlight`, `sub`, `sup`, `smallCaps`, `lang` (a language tag) and `link` (an address with `http:`, `https:` or `mailto:`). A mark this version does not know, or with another value, is handed on as unknown and stays. Loro hands out each mark anew for every run of words it is on, so that a file of a few KB can fill the memory; the text is therefore read in short pieces, and where it has far more formatting than an author gives it, the rest is read without, and the block says so (`formatting` is unreadable). Line breaks, citations and formulas follow the rules for nodes below; a line feed means nothing in a block.
- **The commands** (M01-02a) take one block or several, and change them from top to bottom, in whatever order they are given. Of several, one that is in another one of them goes with it, and one that another device has just taken away is left out. Either all of them can be changed, or none is. Nothing goes into the sketch of a section that another device has deleted or withdrawn meanwhile, where nobody would see it; what is there can be moved out:
  - *Move:* to a place counted without the moved blocks, one behind the other.
  - *Indent:* each goes to the end of the block above it that is not selected itself; the first in its place stays where it is. *Outdent:* each goes behind the block it is in, and the blocks that followed it there go into it, so that no line changes its place on the screen. A collapsed block that gets others into it opens.
  - *Split:* the words before the caret, all of which the caller names, become a new block above, of the same type and with the same tick; a type this version does not know becomes a *thought* there. The block itself keeps its ID, the rest of the words and the blocks in it, and stays in sight when it has nothing left. Where Enter at the end of a block puts an empty one is up to the editor (M01-06).
  - *Join:* the words of a block go to the end of another one, and the blocks in it take its place; then it is taken away.
  - Words that go to another block keep their formatting, also such as this version does not know. Loro cannot move them, only delete them here and write them there. So what another device types among them at the same time stays in the block it was typed into, where it can be seen; and when two devices split or join the same block at the same time, the words are in both places afterwards, or twice in the block when both take it back. Twice is better than lost. A block with more formatting than can be read is neither split nor joined to another one.
- **Anything can stand there, and what can be shown is shown:**
  - Section and node name each other. Where they do not agree, the section's word counts, except that the node `meta.unsortedRootId` names is for unsorted blocks. Blocks at the top of the tree are read after the unsorted ones, and after them those of a section that is not there; of two nodes for one section, the blocks of both are read, those of the named one first. Missing nodes are made, and section and node name each other again, in a commit the undo stack leaves out (`ensureSketchRoots`), before a block is put into a sketch without a node.
  - Blocks stand at most 100 levels deep. What is nested deeper is read side by side, in its order, and nothing is put there any more: a move that would take a block, or one in it, deeper than that is refused. Where a block goes is counted among those that stand in the same node, so beside blocks that are only shown there, its place can differ from the one the author chose.
  - Blocks at the top of the tree are moved to where they are shown, all of them in their order, ahead of the author's next change to one.
  - A block with something else in place of its text, which a newer version may understand, can be moved, but neither written into nor taken away. Plain words are shown and become a text, as in [Meta and brief](#meta-and-brief).

## What is deleted

Decided in M01-01c (`packages/core/src/document/trash.ts`). **Nothing leaves the document.** Loro would decide between "delete this node" and another device's "bring it back" or its words by which came later, and the loser would be gone without anybody seeing it: a device that was offline while another one cleared the trash would lose what its author wrote or restored. So what leaves the trash is marked, and no longer shown.

- **After 30 days,** when the project opens for writing, and when the author empties the trash, a section directly in the trash gets `purged: { at, of, words }`: the time, the date of the deletion that this ends, and a fingerprint of everything that the section and those inside it say. That is what the author wrote or chose: titles, key statements, kind, status, target, number, and the text, type and tick of the blocks; later the prose. What stands at its default is left out, so that a field that a later version adds makes a difference only where it is used. Formatting, and whether a block is collapsed, do not count. Emptying the trash is a command like any other (`outline.emptyTrash`) and can be undone in the same session; the 30 days run out in a commit the undo stack leaves out.
- **A mark counts** while it belongs to this very deletion and the section still says the same. If another device has written into it before it learned of that, the trash shows the section again. If another device has brought it back, it is in the outline as it was, with all that was in it. A mark that does not count is taken away as soon as a device sees it, after an import, an undo or redo and when the project opens. Otherwise an undo or redo could make it count again, and a section the author has just deleted would be in no view.
- **Nothing leaves the trash unseen.** `deleted: { at, words }` is written with every deletion: since when the 30 days run, and what the section said then. If it says something else when the project opens for writing, because another device had been writing into it, the 30 days begin anew. The author empties the trash as it was shown: `outline.emptyTrash` gets the fingerprint of each section with it and leaves one alone that says something else by now.
- **Where the date is missing** (invariant 6), cannot be read or lies before the project was created, the 30 days begin when the project next opens for writing. The same holds for withdrawn sections that the trash shows, which are not dated at first. Those that are as they were born are never shown, so nothing has to be done about them.
- **Clocks can be wrong.** A date that is still to come is left alone, by the device whose clock is behind as well as by all others if the clock was ahead at the deletion; such a section stays until then, or until the author empties the trash. A mark that is dated more than a day ahead does not count, because a clock that is a year ahead would end the 30 days at once. What cannot be noticed: if the clock that dated a deletion was behind by weeks, a device with the right time ends the 30 days that much too early. The section is then still in the document.
- **Blocks that were taken away** stay as emptied nodes. 20,000 of them, among 5,000 that are shown, make a project larger by 2.5 MB and its opening slower by 0.15 s (measured on the cloud machine, M01-01c); they are not worth a rule that could lose something.
- **The words are still in the file,** because Loro keeps the history of a project, and with it every word that was ever deleted. The app must not say otherwise. Whoever has to be rid of them needs a copy of the project without its history (M04-07).

## Prose in Loro

Tried in M00-11k and M00-11m, decided in M00-11j ([ADR-0004](../decisions/0004-editor-prosemirror.md#spike-results-m00-11m-lists-quotes-theorems-figures-and-tables-in-one-text)). A section is one `LoroText`, so that a word stays where it was typed whatever happens to the paragraph, list or table around it, and an anchor on a sentence stays on its characters.

- **A line** is a block with words of its own: a paragraph, a run-in heading, a whole block of code, the TeX source of a display formula, the caption of a figure. It starts with a line feed that carries the mark `line:…`; the other marks of the table say what the line is. `…` is the line's name, the same in all its marks, and a later name sorts behind an earlier one. Text in front of the first such line feed is a paragraph without an ID.

| Mark on the line feed | Says | Missing means |
|---|---|---|
| `line:…` | the ID (`par-…`, `fig-…`, `eqn-…`), or nothing where a line has none | the line feed starts no line |
| `kind:…` | `type` and its attributes: language of the code; image, alternative text and label of a figure; label of a formula | a paragraph |
| `in:…` | what the line stands in, from the outside to the inside, as a list of entries | nothing around it |
| `lineLang:…` | the language, where it is not the section's | the section's |
| `from:…` | the sketch blocks it was formulated from (`derivedFrom`) | none |

- **Only marks with the line's own name count.** Loro can leave a neighbour's marks on a line feed (below). Of several `line:…` the last name is the line's own, and a `kind:…`, `in:…`, `lineLang:…` or `from:…` with another name says nothing. Otherwise a paragraph, which has no `kind:…`, would take its neighbour's.
- **An ID that is missing or stands there twice** is replaced by a stand-in when the editor opens, and the stand-in is stored with the author's next change. So is the ID of the paragraph that an empty section shows.
- **An entry of `in`** has a `type` and an `id`. Lines next to each other that name the same quote, theorem, item or cell stand in the same one. An item is one entry with its list (`bulletList`, `orderedList`), and items of one kind next to each other are one list. A theorem's entry has its `kind`, `title` (plain text) and `label`. A cell's entry has its table, `row`, `cell`, `column`, `header`, `colspan`, `rowspan` and the table's `label`; a table's caption is a line whose entry has `part: 'caption'` instead of a cell. What a group says of itself is repeated in each of its lines, and the first one counts. So every row of lines is a valid document, whatever two devices did at the same time.
- **Only lines have `lang` and `derivedFrom`;** a list, a quote or a table has what its lines have. The citation of a block quote is an ordinary one at the end of its last line.
- **A node between the words** (citation, footnote, inline formula, cross-reference, link to a note, term, line break) is the character U+FFFC with a mark `atom:…` that holds its type and attributes. A changed one is a new character. A footnote's mark holds its ID only; its text is the container `footnote:<fntId>`.
- **`…` is unique for every mark of a line or an atom,** because Loro changes or removes a mark also on what another device inserts right behind it ([limit 3](../decisions/0004-editor-prosemirror.md#spike-results-m00-11k-a-section-of-prose-as-one-loro-text)). Bold, italic, links, `lang` for words in another language and the other formatting of words are marks that are shared; Loro looks up how a mark grows by the part in front of the colon, so no such mark has the name of a line's or an atom's. A line feed or U+FFFC without its mark is plain text, as the line feeds inside a block of code are.
- Formatting and `lang` go on with what is typed at their end; links, the marks of lines and atoms and marks this version does not know do not (`packages/core/src/document/marks.ts`).
- Every document that reads or writes such a text configures the marks first, where `packages/core` opens it; Loro refuses to write one it has no style for.
- Paragraphs cannot be moved, only taken out and put in again: what another device types into one meanwhile stays where it was.

**What other devices wrote is checked when it is read,** in both forms: unknown types, marks and fields stay in Loro and are shown as unknown; nesting, entries, tables and what one change may write have limits (values in ADR-0004, M00-11l and M00-11m). Where the editor and Loro no longer agree, the editor becomes read-only and says so.

## Entities

Types below are the contract; the implementation defines them with zod in `packages/core/src/schema/` and derives TypeScript types from the schemas.

```ts
type SectionStatus = 'idea' | 'sketched' | 'drafted' | 'revised' | 'final';

interface Section {               // data of an outline tree node
  id: `sec-${string}`;
  title: LoroText;
  kind: 'section' | 'frontmatter' | 'appendix';
  status: SectionStatus;
  targetWords: number | null;
  keyStatement: LoroText;         // one-sentence summary ("Kernaussage")
  numberingOverride?: string;     // rarely used, e.g. "Exkurs"
  sketch: TreeID;                 // the section's node in the tree `sketch`
  deleted?: { at: string; words: string }; // since when the trash has it, and what it said then, as a fingerprint; read only directly under the trash or nursery node (invariant 6)
  purged?: { at: string; of: string; words: string }; // it has left the trash: the date of that deletion, and what it said (What is deleted)
  born: { parent: `sec-${string}` | null; title: string };
                                  // written once, in the commit of the birth (invariant 6)
}

interface CitationRef {
  sourceId: `src-${string}`;
  locator?: { label: LocatorLabel; value: string };  // see references.md
  prefix?: string;                 // e.g. "vgl."
  suffix?: string;
  suppressAuthor?: boolean;
}

interface Source {
  id: `src-${string}`;
  citekey: string;                 // unique, human-readable, e.g. "kellogg1988"
  csl: CslItem;                    // CSL-JSON item (+ x-scholion extension fields)
  tags: string[];
  readingStatus: 'unread' | 'reading' | 'read' | 'excerpted';
  rating?: 1 | 2 | 3;
  attachments: { sha256: string; name: string; mime: string }[];
  origin: { kind: 'doi' | 'isbn' | 'pmid' | 'arxiv' | 'url' | 'import' | 'zotero' | 'manual'; ref?: string };
  addedAt: string;
}

interface Excerpt {
  id: `exc-${string}`;
  sourceId: `src-${string}`;
  kind: 'quote' | 'paraphrase' | 'note';
  text: LoroText;
  locator?: { label: LocatorLabel; value: string };
  pdfAnchor?: { page: number; rects: number[][]; textQuote: { exact: string; prefix: string; suffix: string } };
  comment: LoroText;
  tags: string[];
  createdAt: string;
}

interface Debate {
  id: `deb-${string}`;
  title: LoroText;
  question: LoroText;
  context: LoroText;
  status: 'open' | 'drafted' | 'decided';
  positions: LoroMovableList<Position>;
  ownView: { positionId: `pos-${string}` | null; custom: LoroText; reasons: LoroText };
  decision: { needed: 'required' | 'not-required' | 'unknown'; explanation: LoroText }; // computed suggestion + user override
}
interface Position {
  id: `pos-${string}`;
  name: LoroText;                 // e.g. "Rechtsprechung", "h. L.", "ΛCDM"
  thesis: LoroText;
  proponents: CitationRef[];
  resultInCase: LoroText;         // what this position leads to in the user's case/question
  arguments: LoroMovableList<Argument>;
}
interface Argument {
  id: `arg-${string}`;
  stance: 'pro' | 'contra';       // relative to its position
  kind: ArgumentKind;             // pack-defined, e.g. wording | system | history | purpose | empirical | theoretical | methodological | practical
  text: LoroText;
  strength: 1 | 2 | 3;
  citations: CitationRef[];
  rebuts: `arg-${string}`[];      // arguments this one answers
}

interface Derivation {
  id: `drv-${string}`;
  title: LoroText;
  mode: 'math' | 'interpretation' | 'deduction' | 'free';
  assumptions: LoroMovableList<{ id: `asm-${string}`; text: LoroText; exprKind: 'tex' | 'text' }>;
  steps: LoroMovableList<{
    id: `stp-${string}`;
    expr: LoroText; exprKind: 'tex' | 'text';
    justification: LoroText;       // required for status "complete"
    refs: string[];                // asm-/stp- ids
    rule?: string;                 // deduction rule name (∧E, →I …)
    depth?: number;                // subproof depth for deduction mode
    note: LoroText;
  }>;
  result: LoroText;
}

interface Board {
  id: `brd-${string}`;
  title: LoroText;
  nodes: Map<`crd-${string}`, {
    id: `crd-${string}`;
    kind: 'text' | 'ref' | 'group' | 'ink' | 'file';
    x: number; y: number; w: number; h: number;
    ref?: { type: 'block' | 'par' | 'section' | 'note' | 'source' | 'excerpt' | 'debate' | 'derivation'; id: string };
    text?: LoroText;
    color?: PigmentToken;
    ink?: { paths: string[] };     // SVG path data from perfect-freehand
  }>;
  edges: Map<`edg-${string}`, { id: `edg-${string}`; from: string; to: string; label?: string; kind: 'supports' | 'attacks' | 'relates' | 'sequence' }>;
}

interface Term {
  id: `trm-${string}`;
  term: string;
  abbreviation?: string;
  definition: LoroText;
  synonyms: string[];              // also used by the consistency check
  firstUseExpand: boolean;         // "Bundesgerichtshof (BGH)" on first use in exports
  lang?: string;
}

interface InboxItem {               // inbox (captures, share targets) and parking lot (Mod+J)
  id: `blk-${string}`;              // kept when the item is dragged into a section as a sketch block
  kind: 'inbox' | 'parking';
  text: LoroText;
  capturedFrom?: { url?: string; title?: string; app?: string };   // share target metadata
  createdAt: string;
}

interface SentenceRecord {          // see versioning.md
  id: `snt-${string}`;
  blockId: `par-${string}` | `fig-${string}`;   // a figure's line is its caption
  status: 'active' | 'deleted' | 'merged';
  anchor?: Uint8Array;              // encoded Loro cursor at sentence start; none once an edit deleted it, until the ledger's next commit
  versions: LoroList<{ t: string; text: string; content?: unknown /* PM slice JSON */; src: Provenance; dev: string; ref?: string }>;
  variants: LoroMovableList<{ id: `var-${string}`; text: string; content?: unknown; label?: string; t: string }>;
  splitFrom?: `snt-${string}`;
  mergedInto?: `snt-${string}`;
  createdAt: string;
}
type Provenance = 'typed' | 'pasted' | 'imported' | 'ai' | 'restored' | 'variant' | 'external' | 'template';

interface Snapshot { id: `snp-${string}`; name: string; note: string; auto: boolean; reason?: 'daily' | 'before-import' | 'before-ai-apply' | 'before-migration' | 'manual'; frontiers: Uint8Array; createdAt: string; device: string }

interface ChangeSet {               // see ai-interop.md
  id: `chg-${string}`;
  origin: 'ai-paste' | 'mcp' | 'external-file' | 'import' | 'review-package';
  createdAt: string;
  base: Uint8Array;                 // frontiers the proposal was made against
  ops: ChangeOp[];
  decisions: Record<number, 'pending' | 'accepted' | 'rejected' | 'edited'>;
  status: 'pending' | 'applied' | 'rejected' | 'partial';
  summary?: string;
}
```

## Invariants (tested with property tests)

1. Every section node of the outline has exactly one node in the tree `sketch`, which names it, and one `prose:` text; the trash and nursery nodes, which are no sections, have neither.
2. The IDs `packages/core` hands out are unique per project and their prefix matches their kind. In Loro an ID can be missing or stand twice, after changes on two devices at the same time, until the author's next change; whoever reads it gets a stand-in meanwhile.
3. Section numbers are derived from the tree and the numbering scheme; they are never stored (except `numberingOverride`).
4. Every sentence of every prose block maps to exactly one `active` ledger record, and the record's latest version equals the current sentence text.
5. A citation whose source no longer exists is shown as dangling and reported by a check; it is never silently dropped.
6. Deleting a section moves it under the trash node with `deleted` (the date, and a fingerprint of what it said); after 30 days, or when the author empties the trash, it leaves the trash ([What is deleted](#what-is-deleted)). Whether a section is deleted follows from its place in the tree alone: a move on another device at the same time can win over the deletion and leave the section outside the trash with its `deleted` (M00-10a), and undo or redo on two devices can move a section under the trash node without restoring its `deleted` (M00-10e). Readers therefore take `deleted` only from a section directly under the trash node or the nursery node, ignore it anywhere else, and treat a section in the trash without it as deleted all the same. Nothing ever deletes a tree node. A new section is therefore born under the nursery node, in a commit the undo stack ignores, with `born` (the parent it goes to and its title), and moved to its place in the same command: undoing the creation moves it back instead of deleting it with whatever another device has written into it meanwhile, and redo moves it to its place again (M00-10c). A section directly under the nursery node is *withdrawn*. Sections inside a withdrawn one, which another device put there, are moved back into the outline after every undo and redo and every `doc.import` of updates (sync, load), in a commit the undo stack ignores: to the end of the section the withdrawn one was born in, or of the nearest section up the chain of `born` parents that is in the outline, or to the top level (M00-10e). The trash view lists the deleted sections and the withdrawn ones that hold more than they were born with — other words in the title, another status, a key statement, blocks in its sketch — because another device wrote into them before or after the undo; one it lists is restored like a deleted section, one as born stays hidden and comes back only through redo (M00-10e).
7. Attachments are referenced by SHA-256; a missing file is reported, never auto-removed from the data.

## Commands

All mutations go through named commands in `packages/core/src/commands/` (`@scholion/core/commands`, M01-02), run by the one `CommandLayer` of an open project (`outline.moveSection`, `sketch.setBlocks`, `prose.sendToText`, `source.addByIdentifier`, `debate.addArgument`, `changeSet.apply` …). A command:

- has a zod argument schema, and a pure implementation that gets the document, the environment (clock and randomness) and the arguments, writes and never commits, and returns a typed result: `prepare` for what goes ahead in a commit of its own, `run` for the author's change. It checks everything before it writes. One that throws after it has written, or fails only then, is a mistake in our code: the layer takes the half back in a commit the undo stack leaves out, and throws. The undo history is gone then, because letters that come back are new ones to Loro, and the steps of before would take back the wrong ones;
- changes a text by saying what it takes away and what it puts there, and is refused as `outdated` where the text says something else by now, so that a change made for other words never lands. It is refused before anything is written, also in `prepare`;
- runs inside one Loro transaction (`doc.commit` with origin and message; the origin names the command, because the undo manager's `onPush` sees only the origin); where something is born, two, the first with an origin the undo stack excludes: `outline.createSection` (invariant 6), every command that makes a sketch block ([Sketches in Loro](#sketches-in-loro)), and every later one that makes an object with a text of its own; the repair of an ID, of a missing text, of a hidden node and of a section's node in `sketch` goes ahead of the author's change in such a commit, too;
- is undoable through Loro's `UndoManager` (local peer only, merge interval 0) as one undo step: every command runs in an undo group of its own, and so does every step of typing, which goes on until a new word starts, a pause of 500 ms, another place, a command that is not typing, or another device's change in the same text (in the prose, the section), except that a composition of an input method is one step however long it takes ([interaction.md](../ux/interaction.md#undo-toasts-and-confirmations)); the undo stack holds 1,000 steps, because Loro's 100 are used up by a hundred words, and more cost nothing measurable; Loro's own merge interval counts from a step's first change, so it would cut steady typing inside words and merge commands into the typing around them (M00-10c, M00-11f); the command layer owns the undo manager and its callbacks `onPush` and `onPop`, which no editor plugin may take (`LoroUndoPlugin` does, M00-11f); commits the app makes on its own, such as the commit in which a section is born, carry an origin the undo stack excludes, and they leave the redo stack as it is. Undo and redo take back only this device's changes: a move or value another device set later stays. Loro still pops and reports a step that such a commit of this device left without effect, or whose operations change nothing, so the command layer passes over every step that leaves the document as it was (compared with `doc.diff` between the versions before and after, not with events, which report deleting an absent key as a change; where only texts differ, with the way back as well, because letters replaced by the same ones are a difference that nobody sees) and names only a step that changed something (a text diff can also report marks a range already had, but since Loro 1.21.3 only next to a real change, ADR-0003, M00-10d); after every undo and redo, every `doc.import` of updates and when a project opens for writing, it moves sections out of withdrawn ones (invariant 6, M00-10e);
- carries sentence anchors through undo and redo, for a *companion* that the ledger will be (M04): before a step begins and before every undo and redo it asks the companion for fresh cursors, for the anchors of the blocks concerned, and hands them to the undo stack. So that the companion knows which blocks those are, it hears the command with its arguments, or for undo and redo what it gave that step itself; after an undo or redo the companion gets them back moved, and writes back those whose character died, in a commit the undo stack excludes ([versioning.md](versioning.md#anchors-under-undo-sync-and-trimming), M00-10d);
- sets the origin of a commit the undo stack excludes before every write (`setNextCommitOrigin`), not only at `doc.commit`: some reads commit what is pending — `doc.diff`, `doc.export`, resolving a cursor on a deleted character — with the origin set for the next commit, once, or with none, and a write committed without its origin becomes an undo step of its own, which the next undo would take back instead of the author's last change (M00-10d); after each such commit within a command the layer sets origin and message again, for what follows;
- reports a trap in Loro (a WebAssembly `RuntimeError`, as from a panic inside Loro) as the failure `broken`, which ends the document (M01-02b): after a panic Loro keeps a lock held, local changes trap in their commit, and neither the undo manager nor the document can be freed ([ADR-0003](../decisions/0003-crdt-loro.md#sentence-anchors-m00-10d-passed-under-five-rules-for-the-command-layer)). So the command layer touches it no more and refuses every command, undo, redo and import with the same failure. Whoever meets a trap while reading beside the commands, a view for example, tells the layer (`failed`). The app closes the editors on it at once, because they show text but take no more input, opens the project from storage in a new `LoroDoc`, and tells the user that the undo history is gone. Nothing is read from the broken document: what was committed before and is not stored yet is stored from the bytes Loro handed out at each commit (M01-03). If it broke during an import, the bytes are not tried once more by themselves: they are, or will be, in a stored file, and one over which Loro fails while the project opens is left out and reported ([storage-sync.md](storage-sync.md#reading-and-writing-them)). After anything but a panic the failure says that Loro itself is broken, too (`isLoroBroken`): its memory is as it was in the middle of the work, and a module that was loaded once cannot be initialised again ([ADR-0003](../decisions/0003-crdt-loro.md#loro-1214-the-version-the-app-starts-with-m01-01)), so the page, or the worker, loads anew first. It does so as well if the project breaks while it opens and leaving files out does not help, because Loro also panics when memory runs out, and then no document can be opened any more;
- records where the change comes from (`source`: `ui`, `ai`, `mcp`, `external`, `sync`, `import`, `template`) so that provenance and permissions are uniform, in the message of the commit, `ai:project.rename`; whoever is not the user interface has to say it, so that no change of an AI is recorded as the author's; the author's own changes carry none, because Loro keeps commits with different messages apart: 20,000 letters typed one by one take 596 bytes as one change and 5,234 as 20,000 (measured for M01-02);
- declares who may call it (`ui`, `mcp-propose`, `mcp-apply`) — the MCP server can only call what is declared safe for it.

Changes of other devices come in through the layer as well (`receive`). None of them gives the project another ID or takes its `formatVersion` away, which would lock the author out: the layer writes back what was there, in a commit the undo stack leaves out. A higher `formatVersion` stays and is reported, because a later version of the app writes one; nothing more may be written into the document then (M01-02b). An update with changes under the peer ID of this very session, more than the session has written, is not taken in and ends the session as well (`taken-peer`, M01-03d): two changes with the same number are one to Loro, so the author's next ones would be lost on every device that has the others already. The app opens the project again, which gives the session a new ID.
