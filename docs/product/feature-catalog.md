# Feature catalog

Every feature has a stable ID used in the roadmap, commits and tests (`test('SKZ-01 …')`).

- **Priority:** P0 = required for the public beta, P1 = required for 1.0, P2 = after 1.0 (architecture must not block it).
- **MS** = milestone in [../roadmap/README.md](../roadmap/README.md).
- **AC** = acceptance criteria. Each feature is done only when its AC pass on phone, tablet and desktop viewports, in English and German, with keyboard and the automated screen-reader semantics checks (manual screen-reader checks before releases, D-14), offline.

Specifications live in the linked technical documents; this catalog is the index.

## APP — Shell and navigation

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| APP-01 | Instant start | P0 | M01 | First visit shows a writable page in < 1.5 s (mid-range phone, cold cache over 4G emulation); no dialog before the first keystroke. |
| APP-02 | Project list and switcher | P0 | M01 | Create, rename, duplicate, archive, delete (to trash with 30-day restore); search by title; last-opened first. |
| APP-03 | Command palette (Mod+K) | P0 | M01 | Fuzzy search over all commands, sections, notes, sources; shows shortcut per command; fully keyboard and screen-reader operable. |
| APP-04 | Quick open (Mod+P) | P0 | M01 | Jump to any section, note, debate, derivation, board or source in ≤ 3 keystrokes on typical names. |
| APP-05 | Global search | P1 | M05 | Full-text across all layers and objects with filters (type, section, source, tag); results in < 100 ms for 300-page projects. |
| APP-06 | Responsive layout system | P0 | M01 | Phone, tablet, desktop and wide layouts per [../ux/principles-and-layout.md](../ux/principles-and-layout.md); no horizontal scroll at 320 px width. |
| APP-07 | Themes | P0 | M01 | Light, dark, high-contrast and "reading room" (warm) themes; follows system by default; all meet contrast rules. |
| APP-08 | Settings | P0 | M01 | Searchable settings with sensible defaults; every setting takes effect immediately; reset per section. |
| APP-09 | Universal undo/redo | P0 | M01 | Text edits, structural moves, type changes, deletions and bulk operations are undoable; destructive actions show an undo toast instead of a confirm dialog. |
| APP-10 | Data-safety indicator | P0 | M01 | Shows where data is stored, whether storage is persistent, when a file or backup was last saved; warns calmly when at risk. |
| APP-11 | Network activity log | P1 | M09 | Lists every outbound request (time, host, purpose); empty when all network features are off. |
| APP-12 | Deep links | P1 | M01 | URL encodes project, section and view; reload restores the same place. |
| APP-13 | Multiple windows | P2 | — | Desktop app can open two projects or two views side by side. |
| APP-14 | Back and forward | P0 | M01 | Every jump (link, cross-reference, search result, quick open, view change) is a history entry; browser back/forward, Alt+←/→, Cmd+[ / ], mouse buttons and the Android back gesture work; scroll and caret are restored; a "Back to …" chip appears for 8 s after a long jump. |
| APP-15 | Peek previews | P1 | M05 | Hover (400 ms), long press or Space on a citation, cross-reference, link, term or footnote shows a preview card; "Open" and "Open beside" work from keyboard and touch. |
| APP-16 | Workspace memory | P0 | M01 | Per project and device: view, split, pane widths, scroll and caret position, collapsed sections and inspector tab are restored on reopening and after reloads. |
| APP-17 | Appearance panel | P0 | M01 | One "Aa" button opens theme, text size, line spacing, line length, writing font and density with live preview; changes apply instantly and are stored per device. |
| APP-18 | Global quick capture | P1 | M08 | Desktop app: a system-wide shortcut opens a small capture window that saves into the inbox of a chosen project, also when the app is in the background. |
| APP-19 | Shortcut customisation | P1 | M10 | Every shortcut can be changed in settings with conflict detection against platform, browser and screen-reader keys; reset per shortcut. |
| APP-20 | Selection toolbar | P0 | M02 | Above selected text: bold, italic, link, cite, footnote, comment, send to sketch/text, copy for AI; keyboard-reachable (Alt+F10); never appears while typing. |
| APP-21 | Drop anything | P1 | M03 | Dropped files are recognised by type (PDF, image, BibTeX/RIS/CSL-JSON, Markdown, Word, archive) and the drop target names the action before release. |

## SKZ — Sketch (outline thinking)

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| SKZ-01 | Outliner editing | P0 | M01 | Enter, Tab, Shift+Tab, Backspace-merge, arrow navigation across blocks, Alt+↑/↓ move, collapse/expand, zoom into a subtree with breadcrumb, drag and drop with mouse, touch and keyboard. |
| SKZ-02 | Block types | P0 | M01 | Thought, question, claim, pro, contra, evidence, definition, example, quote, formula, todo, note-to-self, embed; change via `/`, shortcut or context menu; distinct marker per type that does not rely on colour alone. |
| SKZ-03 | Inline content | P0 | M01–M05 | Bold, italic, links (M01); `@` citations (M03); inline math (M02); `[[links]]` and `#tags` (M05). |
| SKZ-04 | Status and filters | P1 | M01 | Todos with checkbox; filter the sketch by block type or status (e.g. "open questions only"). |
| SKZ-05 | Sections (Gliederung) | P0 | M01 | Sections form a tree with automatic numbering schemes (decimal, German legal A./I./1./a)/aa)/(1), French I./A./1./a), roman); per section: status, target words, key statement. |
| SKZ-06 | Project brief | P0 | M01 | The first line typed becomes the research question; brief holds thesis, audience, scope, deadline, word/page limit, citation style, template; editable inline in the sketch header. |
| SKZ-07 | Parking lot and inbox | P0 | M01 | Mod+J captures text from anywhere into the parking lot without moving focus; on phones the capture button in the bottom navigation does the same; inbox shows captures from share targets; items can be dragged into sections. |
| SKZ-08 | Multi-select and bulk actions | P1 | M01 | Shift+click/arrow and touch selection; change type, move, delete, send to text for all selected blocks. |
| SKZ-09 | Paste intelligence | P1 | M01/M03 | Pasted bullet lists (Word, Docs, Markdown, plain text) become blocks with nesting; a pasted DOI/ISBN/URL offers "add as source". |
| SKZ-10 | Ausformulieren (send to text) | P0 | M02 | Selected sketch blocks create a draft scaffold in the section's prose layer, each paragraph linked back to its origin ("derived from"); the link is visible in the margin rail. |
| SKZ-11 | Block references and transclusion | P2 | — | A block can be embedded elsewhere and stays in sync. |
| SKZ-12 | Section templates | P1 | M10 | Insert discipline structures (e.g. Prüfungsschema, IMRaD sub-structure) as sketch blocks. |
| SKZ-13 | Typed markers | P0 | M01 | Typing `[?]`, `[!]`, `[+]`, `[-]`, `[>]`, `[=]`, `[e]`, `["]`, `[$]`, `[ ]` or `[~]` and Space at the start of a block sets its type (same notation as the project files); `? ` also makes a question; Mod+Z restores the typed text. |

## TXT — Text (drafting)

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| TXT-01 | Prose editor per section | P0 | M02 | Headings come from the outline; paragraphs, lists, block quotes; continuous scrolling across all sections with virtualization; with 100,000 words the editor adds at most 8 ms to a keystroke ([quality.md](../tech/quality.md#performance-budgets)). |
| TXT-02 | Split view sketch / text | P0 | M02 | Side-by-side on desktop and landscape tablet, toggle on phone; both sides follow the current section. |
| TXT-03 | Footnotes | P0 | M02 | Insert with Mod+Alt+F, automatic renumbering, edit inline in a popover, footnote panel; citations in note styles create footnotes automatically. |
| TXT-04 | Mathematics | P0 | M02 | `$…$` inline and `$$…$$` display LaTeX with live preview; visual editor (touch-friendly) as alternative; numbered equations with references; chemistry notation (mhchem). |
| TXT-05 | Tables | P1 | M02 | Create, resize, CSV paste/import, header rows, captions with numbering. |
| TXT-06 | Figures | P1 | M02 | Insert local images, caption, numbering; alt text required before export (check warns). |
| TXT-07 | Cross-references | P1 | M02 | Reference sections, figures, tables, equations, theorems and Randnummern; labels update automatically after reordering. |
| TXT-08 | Typography automation | P0 | M02 | Language-correct quotes, non-breaking spaces (after §, Art., before units, in abbreviations like "z. B."), dashes, ellipsis; undo restores the literal character. |
| TXT-09 | Focus mode | P0 | M02 | Hides all chrome, typewriter scrolling optional, adjustable line length (default about 66 characters). |
| TXT-10 | Counts and budgets | P0 | M02 | Words and characters per section and total, with or without footnotes; progress against target per section. |
| TXT-11 | Margin rail (Randspalte) | P0 | M02/M04 | Per paragraph: markers for versions, sources, comments, provenance, derived-from link; tap or click opens details. |
| TXT-12 | Comments | P1 | M04 | Anchored to text ranges, survive edits, resolvable, filterable. |
| TXT-13 | Code blocks | P1 | M02 | Syntax highlighting, language label, monospace font. |
| TXT-14 | Diagrams | P2 | — | Mermaid blocks rendered lazily. |
| TXT-15 | Randnummern mode | P1 | M02 | Continuous margin numbers per paragraph for commentaries and long legal works; referenceable; exported correctly. |
| TXT-16 | Theorem environments | P1 | M02 | Definition, theorem, lemma, proposition, corollary, proof, example, remark; numbered; referenceable. |
| TXT-17 | Read aloud | P2 | M10 | Uses the platform speech engine; highlights the sentence being read. |
| TXT-18 | Spellcheck and grammar | P1 | M02 | Platform spellcheck in the content language; optional grammar checking (LanguageTool) only after explicit opt-in. |
| TXT-19 | Reverse outline | P1 | M05 | Lists the first sentence of every paragraph per section next to the sketch for comparison. |
| TXT-20 | Text snippets (Textbausteine) | P1 | M02/M10 | `;;` opens a picker of phrases with placeholders (Tab moves between them); own snippets can be created from a selection; discipline packs ship snippet sets in their languages. |
| TXT-21 | Find and replace | P0 | M02 | Find in section, view or project with case, whole-word and regular-expression options; replace one or all; "Replace all" is one undo step and reports the count. |

## SRC — Sources and citations

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| SRC-01 | Library | P0 | M03 | List and table views, search, tags, reading status, rating; handles 10,000 items smoothly. |
| SRC-02 | Add by identifier | P0 | M03 | DOI, ISBN, PMID, arXiv ID or URL resolves to complete metadata via public services after network opt-in; works with pasted text containing the identifier. |
| SRC-03 | Manual entry | P0 | M03 | Type-aware forms including statute, court decision, commentary entry, parliamentary paper (Drucksache), journal article, chapter, thesis, web page. |
| SRC-04 | Import | P0 | M03 | BibTeX/BibLaTeX, RIS, CSL-JSON (Zotero, Citavi, Mendeley, EndNote exports); report of skipped fields; duplicates detected. |
| SRC-05 | Zotero connection | P1 | M03/M08 | Read-only import via Zotero web API key; desktop app watches a Better BibTeX auto-export file and updates changed items. |
| SRC-06 | Cite while writing | P0 | M03 | `@` opens the picker; locator types (page, Rn., §, paragraph, note, line, chapter), prefix ("vgl."), suffix, suppress author, multiple sources per citation. |
| SRC-07 | Citation styles | P0 | M03 | Curated bundled CSL styles plus import of any .csl; live preview; switching style re-renders everything; note styles create footnotes. |
| SRC-08 | Bibliography and lists | P0/P1 | M03/M06 | Bibliography per style (German legal convention: no case law or statutes in the Literaturverzeichnis); abbreviation list (P1). |
| SRC-09 | Excerpts and quotes | P0 | M03 | Per-source excerpts with pinpoint, kind (quote, paraphrase, own note); drag into sketch or text keeps the link and pinpoint. |
| SRC-10 | PDF reader | P1 | M03 | Read PDFs, highlight and annotate; each highlight can become an excerpt with page pinpoint. |
| SRC-11 | Source usage | P1 | M05 | Where each source is cited; uncited sources; sections without sources. |
| SRC-12 | Duplicate handling | P1 | M03 | Detect by DOI/ISBN and fuzzy title; merge keeps all citations. |
| SRC-13 | Quote accuracy check | P2 | — | Compares a quote with the text of the linked PDF page. |
| SRC-14 | Legal norm references | P1 | M05 | Recognises "§ 242 Abs. 1 StGB", "Art. 6 Abs. 1 lit. f DSGVO"; links to official sources; optional index of norms. |

## VER — Versions and provenance

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| VER-01 | Continuous autosave | P0 | M01 | Every change is persisted within 1 s; killing the tab or app loses at most the last second; no "save" needed. |
| VER-02 | Sentence ledger | P0 | M04 | Every sentence has an identity and its own version history across edits, splits, merges and moves ([../tech/versioning.md](../tech/versioning.md)). |
| VER-03 | Sentence history | P0 | M04 | Mod+Shift+H or margin marker opens a timeline with word-level diffs; restore or copy any version; restore is itself undoable. |
| VER-04 | Variants | P0 | M04 | Keep alternative formulations for a sentence or paragraph, switch the active one, compare side by side. |
| VER-05 | Snapshots (Fassungen) | P0 | M04 | Named snapshots on demand (Mod+S offers naming) plus automatic ones (daily, before import, before applying AI changes, before migration). |
| VER-06 | Diff view | P0 | M04 | Compare any two snapshots or a snapshot with now, per section, word-level, side by side or inline. |
| VER-07 | Experiments | P1 | M04 | Fork the project to try a different structure; adopt or discard as a whole. |
| VER-08 | Provenance | P0 | M04/M07 | Each sentence records whether it was typed, pasted, imported, AI-suggested, restored; optional heat-map view. |
| VER-09 | AI-use disclosure | P1 | M07 | Generates an editable statement listing AI interactions and the share of AI-originated text, in the project language. |
| VER-10 | Section time slider | P2 | — | Scrub through the history of a section. |
| VER-11 | Git integration | P2 | M09 | Desktop: the Markdown mirror can live in a git repository with commits per snapshot. |

## Thinking tools

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| DEB-01 | Debate (Streitstand) | P0 | M05 | Question, positions with proponents (citations) and result in the case, arguments pro/contra with kind and strength, rebuttals, own view with reasons. |
| DEB-02 | "Decision needed?" check | P0 | M05 | Compares the results of all positions; if identical, marks the dispute "no decision needed" and explains why. |
| DEB-03 | Debate views | P1 | M05 | Structured list, table (positions × arguments), argument map. |
| DEB-04 | Debate to prose | P1 | M05 | Generates a prose skeleton in the discipline's style (Gutachtenstil, IRAC/CREAC, scientific discussion) into the prose layer for the user to formulate. |
| DRV-01 | Derivation | P0 | M05 | Numbered steps with expression (math or text), justification and references to earlier steps or assumptions; exported as aligned equations or a step table. |
| DRV-02 | Derivation templates | P1 | M05 | Algebraic chain, legal interpretation (wording, system, history, purpose), natural deduction, dimensional analysis. |
| DRV-03 | Step check | P2 | — | Numeric sampling flags steps whose sides are not equivalent. |
| ARG-01 | Argument reconstruction | P1 | M05 | Premises P1…Pn, conclusion, inference note, objections per premise. |
| CAN-01 | Canvas (Leinwand) | P0 | M05 | Cards referencing any object or free text, groups, labelled edges, pan and zoom; 500 cards at 60 fps on a mid-range laptop. |
| CAN-02 | Ink | P1 | M05/M11 | Pen and touch drawing with pressure; palm rejection where the platform supports it. |
| CAN-03 | Cluster to outline | P1 | M05 | Selected cards become a new section with ordered sketch blocks. |
| CAN-04 | JSON Canvas interop | P1 | M06 | Import and export `.canvas` files. |
| NOTE-01 | Notes (Zettel) | P0 | M05 | Atomic notes, `[[links]]`, backlinks, tags, note kinds (literature, permanent, idea). |
| NOTE-02 | Unlinked mentions and local graph | P2 | — | Suggests links; small graph around the current note. |
| TERM-01 | Glossary and abbreviations | P1 | M05/M06 | Terms with definitions and abbreviations; first-use expansion in exports; generated abbreviation list. |
| TERM-02 | Terminology consistency | P1 | M05 | Flags variants of the same term ("DSGVO", "DS-GVO", "Datenschutz-Grundverordnung"). |
| RF-01 | Red thread (Roter Faden) | P0 | M05 | Shows all key statements in order; marks missing ones; lets the user edit them in place. |
| CHK-01 | Checks panel | P0/P1 | M05 | Rule-based findings with jump-to and quick fixes ([../tech/thinking-tools.md](../tech/thinking-tools.md#checks-engine)); every rule can be muted per project. |
| CHK-02 | Submission check | P1 | M06 | Validates against the brief's constraints and template rules before export. |

## FOC — Focus and planning

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| FOC-01 | Focus sessions | P1 | M10 | Start with one line (what, when, where); optional timer (fixed intervals or free); end with "next step" note. |
| FOC-02 | "Where was I?" | P0 | M01 | On reopening a project more than an hour after it was last in front: last position, last next-step note, open questions; one click returns to the spot. |
| FOC-03 | Progress | P1 | M10 | Words per day, sections by status, budget vs. actual; private; no streaks or badges. |
| FOC-04 | Backward planning | P1 | M10 | From the deadline, proposes milestones with buffers; updates from the actual pace. |
| FOC-05 | Gentle reminders | P2 | — | Local notifications only after explicit opt-in. |

## EXP — Export

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| EXP-01 | Export dialog | P0 | M06 | Choose format, scope, layers (text / text + sketch as comments / sketch only), template, citation style; preview; remembers last choice per project. |
| EXP-02 | Word (.docx) | P0 | M06 | Real styles, footnotes, formatted citations and bibliography, table of contents field, captions, cross-reference bookmarks, equations as Office Math, comments for sketch notes; opens without warnings in Word and LibreOffice. |
| EXP-03 | LaTeX | P0 | M06 | `.tex` + `.bib`; biblatex commands or pre-rendered citations; document class templates; compiles with a standard TeX distribution and Tectonic. |
| EXP-04 | PDF | P0 | M06 | Rendered in the app (Typst, WebAssembly) with templates; tagged for accessibility where supported. |
| EXP-05 | Markdown | P0 | M06 | Pandoc-flavoured Markdown plus CSL-JSON and the CSL file; renders identically with Pandoc `--citeproc`. |
| EXP-06 | HTML | P1 | M06 | Self-contained, accessible, printable. |
| EXP-07 | Typst source | P1 | M06 | `.typ` project that compiles with Typst CLI. |
| EXP-08 | More formats | P1/P2 | M06 | ODT (P1), EPUB, JATS, RTF (P2) via an optional, separately downloaded Pandoc module. |
| EXP-09 | Skeleton export (Gerüst) | P0 | M06 | Outline, key statements and sketch blocks as placeholders or comments into Word/LaTeX, for writing there. |
| EXP-10 | Structure and library formats | P1 | M06 | OPML (outline), JSON Canvas (boards), CSL-JSON/BibTeX/RIS (library). |
| EXP-11 | Slides from outline | P2 | — | HTML slides or .pptx from sections and key statements. |
| EXP-12 | Review package | P1 | M06/M10 | Single HTML file reviewers open offline, comment in, and send back as a comments file that Scholion imports. |
| EXP-13 | Project archive | P0 | M01/M09 | `.scholion` file (zip) containing the complete project; re-importable on any device. |

## IMP — Import

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| IMP-01 | Markdown and Obsidian | P0 | M06 | Files or folders; headings become sections, lists become sketch blocks, paragraphs become prose; wiki links preserved. |
| IMP-02 | Word (.docx) | P1 | M06 | Headings → outline, text → prose, footnotes → footnotes, comments → notes. |
| IMP-03 | LaTeX | P2 | — | Via the optional Pandoc module. |
| IMP-04 | OPML and JSON Canvas | P1 | M06 | Outline and boards round-trip. |
| IMP-05 | Re-import an edited export | P2 | — | Changes come in as a change set for review. |

## AI — Working with any AI, without paid integration

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| AI-01 | Agent-readable project folders | P0 | M07 | Every project folder and archive contains AGENTS.md and README.md explaining structure and editing rules ([../tech/vault-format.md](../tech/vault-format.md)). |
| AI-02 | Copy for AI (context packs) | P0 | M07 | Scope (selection, section, project), role preset, language; copies to clipboard or downloads `.md`; size shown. |
| AI-03 | Paste AI answer → review | P0 | M07 | Pasting an answer that contains a pack marker or a change block opens the review dialog; nothing is applied without review. |
| AI-04 | Change protocol | P0 | M07 | Accepts edited Markdown with `^ids` and JSON change blocks; validates; reports conflicts and unsupported operations clearly. |
| AI-05 | Role presets | P0 | M07 | Critical reviewer, devil's advocate, gap finder, structure check, citation check, style suggestions, Gutachtenstil check, derivation check, translation — localized. |
| AI-06 | Think-first nudge | P1 | M07 | Optional field "What do you expect the answer to be?" stored with the pack for later comparison. |
| AI-07 | MCP server | P1 | M08 | Local server for MCP-capable clients; read tools by default; changes only as proposals the user reviews. |
| AI-08 | External edit detection | P0 | M08 | Edits made by any program (AI agents, editors) to the project folder become a change set. |
| AI-09 | Optional AI providers | P2 | — | Own API keys or local models behind one provider interface; off by default; clearly marked as optional and possibly paid. |
| AI-10 | Open-in-chat helpers | P2 | — | Opens a supported chat with the pack prefilled where URL prefill exists; clipboard fallback. |

## STO / SYN — Storage, sync, backup

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| STO-01 | Local-first browser storage | P0 | M01 | Data in the origin private file system; persistent storage requested; quota and status shown. |
| STO-02 | Storage adapters | P0 | M01/M08 | Browser storage, local folder (Chromium browsers), native file system (desktop/mobile apps), in-memory (tests, and where a browser offers no storage). |
| STO-03 | Automatic backups | P0 | M09 | Rotating local backups with one-click restore; reminder to export an archive when no backup exists outside the device. |
| STO-04 | iOS storage guidance | P0 | M01 | In Safari tabs on iOS/iPadOS, a calm banner explains installing to the Home Screen before serious work and offers moving existing data via archive. |
| SYN-01 | Folder sync | P1 | M09 | Works through any folder sync (Syncthing, Nextcloud, Dropbox, iCloud Drive, Proton Drive, Google Drive) without conflicts. |
| SYN-02 | Direct cloud sync from the browser | P2 | M09 | WebDAV/Nextcloud first; then Dropbox and Google Drive; user's own account, no server of ours. |
| SYN-03 | Device pairing | P2 | — | Pair two devices on the same network via QR code. |
| SYN-04 | Encrypted sync | P0 | M09 | Synced folders of encrypted projects contain only ciphertext and wrapped keys (built on ENC-01, ENC-04, ENC-08). |
| SYN-05 | Real-time collaboration | P2 | — | Prepared by the CRDT design; not built for 1.0. |

## ENC — Encryption

Specification: [../tech/encryption.md](../tech/encryption.md); decision: [ADR-0012](../decisions/0012-encryption.md).

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| ENC-01 | Encrypted projects | P0 | M01 | A project can be encrypted at creation or later; every byte it stores (updates, snapshots, attachments, change sets, caches) is encrypted with AES-256-GCM; an e2e scan of all stored bytes finds none of the project's text; no title appears anywhere unless allowed. |
| ENC-02 | Passphrase and recovery key | P0 | M01 | Setup requires a strong passphrase (estimated ≥ 10¹⁰ guesses, suggestion available) and a recovery key that the user saves and confirms; both unlock the project; changing the passphrase re-wraps the key without rewriting any file. |
| ENC-03 | Lock and auto-lock | P0 | M01 | Lock now from menu and palette; auto-lock after inactivity (default 30 min); locking clears documents and keys from memory; all tabs lock together. |
| ENC-04 | Encrypted backups and archives | P0 | M01/M09 | Backups and archives of encrypted projects are encrypted; an unencrypted archive needs explicit confirmation; restore requires unlocking. |
| ENC-05 | Encrypted document export | P1 | M06 | Exports from encrypted projects can be saved as AES-256 ZIP that opens with 7-Zip and similar tools. |
| ENC-06 | Notices when content leaves the protection | P1 | M06/M07 | Copying an AI pack, exporting unencrypted files or enabling a plain mirror shows a short notice once per session and project. |
| ENC-07 | Passkey and keychain unlock | P1 | M08/M09 | Unlock with a passkey through the WebAuthn PRF extension where supported, and through the OS keychain in desktop apps; the passphrase always works as well. |
| ENC-08 | Key management across devices | P1 | M09 | Re-key with a new project key; devices refuse unauthenticated key changes in synced folders and warn. |
| ENC-09 | Protection in transit | P0 | M00 | HTTPS only with HSTS; no plain-HTTP requests; hybrid post-quantum key exchange verified on the deployed site for current browsers. |
| ENC-10 | Open-format encrypted backups | P2 | M09 | Archives can be written in the age format and decrypted with the standard `age` tool. |

## COL — Review and collaboration

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| COL-01 | Review mode | P1 | M04/M10 | Comment-only mode; comments list; resolve. |
| COL-02 | Review package | P1 | M06 | See EXP-12. |
| COL-03 | Shared folder projects | P1 | M09 | Two people can work on one project through a shared synced folder; changes merge. |

## I18N, A11Y, PLT, HELP

| ID | Feature | Prio | MS | AC |
|---|---|---|---|---|
| I18N-01 | UI languages | P0/P1 | M00/M12 | English and German from the start; Tier 1 languages reviewed for 1.0; Tier 2 marked beta ([../tech/i18n.md](../tech/i18n.md)). |
| I18N-02 | Content language | P0 | M02 | Per project and per block; drives spellcheck, hyphenation, quotes, sentence segmentation, citation locale. |
| I18N-03 | Right-to-left | P1 | M12 | Arabic, Hebrew, Persian UI fully mirrored; mixed-direction text correct. |
| I18N-04 | Locale-aware formatting | P0 | M00 | Dates, numbers, sorting (bibliographies) via Intl APIs. |
| I18N-05 | Translation workflow | P0 | M00 | Message extraction, PO catalogs, pseudo-locales in tests; Weblate-ready. |
| A11Y-01 | WCAG 2.2 AA | P0 | all | Automated checks on every page in CI; manual audit before 1.0. |
| A11Y-02 | Keyboard and screen reader | P0 | all | Every function operable without a pointer; meaningful names, roles, live regions. |
| A11Y-03 | Visual adaptability | P0/P1 | M01/M12 | 200 % text scaling without loss, reduced motion, high contrast, legibility font, spacing controls. |
| A11Y-04 | Accessible exports | P1 | M06 | Heading structure, alt texts, language tags, tagged PDF where the engine supports it. |
| PLT-01 | Installable offline web app | P0 | M00/M01 | Installs on all major browsers; starts offline. |
| PLT-02 | Desktop apps | P1 | M08 | Linux (AppImage, deb, rpm, Flatpak), Windows, macOS builds from CI; signed where possible. |
| PLT-03 | Mobile store apps | P1/P2 | M11 | iOS/iPadOS and Android builds after the platform spike. |
| PLT-04 | Share targets | P1 | M11 | Share text, links and files from other apps into the inbox. |
| PLT-05 | Updates | P0/P1 | M00/M08 | Web app: "new version" prompt, never a forced reload while editing; desktop: signed auto-update. |
| PLT-06 | File associations and links | P1 | M08 | Opening a `.scholion` file or app link opens the project. |
| HELP-01 | First run | P0 | M01 | As in [../ux/onboarding-and-help.md](../ux/onboarding-and-help.md#first-run). |
| HELP-02 | Interactive tutorial | P0 | M10 | ≤ 90 s, five steps, learning by doing, skippable and resumable. |
| HELP-03 | Just-in-time hints | P1 | M10 | At most one hint per session; dismissible; can be turned off. |
| HELP-04 | Example projects | P0 | M10 | Law, sciences, humanities examples ([../../fixtures/samples](../../fixtures/samples)). |
| HELP-05 | Help center | P1 | M10 | Searchable, localized, offline; shortcut sheet (Mod+/). |
| HELP-06 | Template gallery | P0 | M10 | Templates per discipline and genre with preview ([discipline-packs.md](discipline-packs.md)). |
| HELP-07 | What's new | P1 | M12 | Short, dismissible changelog after updates. |
