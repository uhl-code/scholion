# Data model

The canonical state of a project is **one Loro document** (CRDT). Everything a user creates lives in it, except binary attachments (PDFs, images), which are files referenced by hash. Human- and AI-readable files are a *mirror* of this document ([vault-format.md](vault-format.md)); they are never the source of truth.

## Identifiers

- Format: `<prefix>-<8 characters>` using lowercase Crockford base32 (`0123456789abcdefghjkmnpqrstvwxyz`), e.g. `blk-7hk2mn9q`. Generated with `crypto.getRandomValues`; uniqueness checked within the project.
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
- Each editing session gets a fresh random Loro peer ID (never reused), as Loro requires unique peers for concurrent editors.
- Only one window per device writes a given project, and only while it is in front: the Web Locks API grants the write lock; the others follow through BroadcastChannel. One that is visible next to the writer shows "Open in another window — switch here?" ([One window writes](storage-sync.md#one-window-writes)).

## Document layout

```
LoroDoc
├── meta            LoroMap   formatVersion, projectId, title, createdAt, contentLang,
│                             packIds[], settings (LoroMap), trashRootId, nurseryRootId
├── brief           LoroMap   question (LoroText), thesis (LoroText), audience, scope (LoroText),
│                             deadline, wordLimit, wordLimitCountsFootnotes, pageLimit,
│                             citationStyleId, templateId, numberingScheme
├── outline         LoroTree  nodes = sections (see below); two hidden roots: the trash node holds
│                             deleted sections, the nursery node new and withdrawn ones (invariant 6)
├── sketch:<secId>  LoroMap   ProseMirror document (sketch schema) — one root container per section;
│                             "sketch:root" holds blocks not yet placed in a section
├── prose:<secId>   LoroMap   ProseMirror document (prose schema) — one per section
├── notes           LoroMap   noteId → { id, title (LoroText), kind, tags (LoroList), createdAt }
├── note:<nteId>    LoroMap   ProseMirror document (note schema)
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

**Device-local state** never enters the document and is never synced: interface preferences (theme, text size, density, shortcuts), workspace memory per project (view, panes, scroll and caret, collapsed sections, inspector tab), navigation history, recent projects and the personal snippet library (snippets the user made available in all projects; exportable as a file). It lives in IndexedDB of the origin or the desktop app's settings file and can be reset in settings. One exception: the chosen language of the interface lives in `localStorage`, because it must be known before the first text appears ([i18n.md](i18n.md#ui-translation)).

Rich text that users edit inside structured objects (debate theses, derivation steps, excerpts) is stored as `LoroText` with marks; longer structured text (notes, sketch, prose) uses ProseMirror documents bound through `loro-prosemirror`.

A container that is created on first use under a key another peer may also use, such as a `ledgerIndex` list for a block, is a mergeable container (`ensureMergeableList` and its siblings on `LoroMap`): two peers creating an ordinary child container under the same key concurrently each make one, and the map keeps only one of them, which hides the other's entries. Loro deprecated `getOrCreateContainer` for this reason (found in M00-10).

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
  collapsed: boolean;
  deletedAt?: string;             // dates the deletion; read only under the trash node (invariant 6)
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
  blockId: `par-${string}`;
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

1. Every section node of the outline has exactly one `sketch:` and one `prose:` container; the trash and nursery nodes, which are no sections, have neither.
2. IDs are unique per project and their prefix matches their kind.
3. Section numbers are derived from the tree and the numbering scheme; they are never stored (except `numberingOverride`).
4. Every sentence of every prose block maps to exactly one `active` ledger record, and the record's latest version equals the current sentence text.
5. A citation whose source no longer exists is shown as dangling and reported by a check; it is never silently dropped.
6. Deleting a section moves it under the trash node with `deletedAt`; purge happens after 30 days or on explicit "empty trash". Whether a section is deleted follows from its place in the tree alone: a move on another device at the same time can win over the deletion and leave the section outside the trash with its `deletedAt` (M00-10a), and undo or redo on two devices can move a section under the trash node without restoring its `deletedAt` (M00-10e). Readers therefore take `deletedAt` only from a section directly under the trash node, ignore it anywhere else, and treat a section there without it as deleted all the same (when its purge falls is decided in M01, M01-01). Commands and undo never delete a tree node; only purge does. A new section is therefore born under the nursery node, in a commit the undo stack ignores, with `born` (the parent it goes to and its title), and moved to its place in the same command: undoing the creation moves it back instead of deleting it with whatever another device has written into it meanwhile, and redo moves it to its place again (M00-10c). A section directly under the nursery node is *withdrawn*. Sections inside a withdrawn one, which another device put there, are moved back into the outline after every undo and redo and every `doc.import` of updates (sync, load), in a commit the undo stack ignores: to the end of the section the withdrawn one was born in, or of the nearest section up the chain of `born` parents that is in the outline, or to the top level (M00-10e). The trash view lists the deleted sections and the withdrawn ones that hold more than they were born with — other words in the title, another status, content — because another device wrote into them before or after the undo; one it lists is restored like a deleted section, one as born stays hidden and comes back only through redo (M00-10e). When withdrawn sections are purged is decided in M01 (M01-01).
7. Attachments are referenced by SHA-256; a missing file is reported, never auto-removed from the data.

## Commands

All mutations go through named commands in `packages/core/src/commands/` (`outline.moveSection`, `sketch.setBlockType`, `prose.sendToText`, `source.addByIdentifier`, `debate.addArgument`, `changeSet.apply` …). A command:

- has a zod argument schema and a pure implementation `(doc, args, ctx) => result`;
- runs inside one Loro transaction (`doc.commit` with origin and message; the origin names the command, because the undo manager's `onPush` sees only the origin); `outline.createSection` makes two, the first with an origin the undo stack excludes (invariant 6);
- is undoable through Loro's `UndoManager` (local peer only, merge interval 0) as one undo step: every command runs in an undo group of its own, and so does every step of typing, which goes on until a new word starts, a pause of 500 ms, another place or another device's change in the section, except that a composition of an input method is one step however long it takes ([interaction.md](../ux/interaction.md#undo-toasts-and-confirmations)); Loro's own merge interval counts from a step's first change, so it would cut steady typing inside words and merge commands into the typing around them (M00-10c, M00-11f); the command layer owns the undo manager and its callbacks `onPush` and `onPop`, which no editor plugin may take (`LoroUndoPlugin` does, M00-11f); commits the app makes on its own, such as the commit in which a section is born, carry an origin the undo stack excludes, and they leave the redo stack as it is. Undo and redo take back only this device's changes: a move or value another device set later stays. Loro still pops and reports a step that such a commit of this device left without effect, or whose operations change nothing, so the command layer passes over every step that leaves the document as it was (compared with `doc.diff` between the versions before and after, not with events, which report deleting an absent key as a change) and names only a step that changed something (a text diff can also report marks a range already had, but since Loro 1.21.3 only next to a real change, ADR-0003, M00-10d); after every undo and redo and every `doc.import` of updates it moves sections out of withdrawn ones (invariant 6, M00-10e);
- carries sentence anchors through undo and redo: before every command, undo and redo it hands the undo stack fresh cursors for the anchors of the blocks concerned, and after an undo or redo it writes back the moved ones whose character died, in a commit the undo stack excludes ([versioning.md](versioning.md#anchors-under-undo-sync-and-trimming), M00-10d);
- sets the origin of a commit the undo stack excludes before every write (`setNextCommitOrigin`), not only at `doc.commit`: some reads commit what is pending — `doc.diff`, `doc.export`, resolving a cursor on a deleted character — with the origin set for the next commit, once, or with none, and a write committed without its origin becomes an undo step of its own, which the next undo would take back instead of the author's last change (M00-10d);
- reports a Loro trap (a WebAssembly `RuntimeError` from a panic inside Loro) as a failure that ends the document's instance: the command layer stops writing it, keeps nothing from it that is not already stored, reopens the document from storage in a new `LoroDoc` (the same WebAssembly instance will do, M00-11f), closes the editors on the old one at once, because they show text but take no more input, and tells the user that the undo history is gone — after a panic Loro keeps a lock held, local changes trap in their commit, and neither the undo manager nor the document can be freed ([ADR-0003](../decisions/0003-crdt-loro.md#sentence-anchors-m00-10d-passed-under-five-rules-for-the-command-layer));
- records `ctx.origin` (`ui`, `ai`, `mcp`, `external`, `sync`, `import`, `template`) so that provenance and permissions are uniform;
- declares who may call it (`ui`, `mcp-propose`, `mcp-apply`) — the MCP server can only call what is declared safe for it.
