# Editor

ProseMirror is the editing engine, used through Tiptap 3 for its extension system. Only MIT-licensed `@tiptap/*` packages are allowed; nothing from Tiptap's paid cloud or Pro offering is used (comments, snapshots and AI are built in-house). Each editor instance is bound to its part of the Loro document by a binding of our own, not by `loro-prosemirror`, which loses or doubles text when two devices work on one passage ([ADR-0004](../decisions/0004-editor-prosemirror.md#decided-in-m00-11j)). What is stored is described in [data-model.md](data-model.md#sketches-in-loro); `packages/core` owns it, and `packages/editor` turns it into ProseMirror documents and steps.

The binding keeps these rules:

- Outward, each step writes exactly the characters and blocks it touches, never a difference of two texts. What could fail is looked for before the first write.
- Inward, a change becomes ProseMirror steps, so that the caret, the selection and decorations move along with another device's changes and with undo. What cannot be followed step by step is drawn anew, and the caret returns to its letter.
- Repairs the editor makes on its own, such as an ID for a paragraph that has none or stands there twice, reach the document with the author's next change, in a commit the undo stack excludes, and never after another device's change.
- Opening a document and taking in another device's changes write nothing.
- The command layer owns the undo stack and its callbacks; the editor hands it the selection ([ADR-0003](../decisions/0003-crdt-loro.md#undo-and-sentence-anchors-in-the-prose-editor-m00-11f-loro-holds-the-binding-does-not)).
- Where editor and Loro no longer agree, or drawing or writing fails, the editor becomes read-only, says so, and offers the last words for copying.

## Editor instances

| Instance | In Loro | Schema |
|---|---|---|
| Sketch of a section | the section's node in the tree `sketch` | sketch |
| Sketch of unsorted blocks | the node for unsorted blocks in the same tree | sketch |
| Prose of a section | `prose:<secId>` | prose |
| Note | `note:<nteId>` | note (prose without footnotes and figures) |
| Small rich fields (debate thesis, step justification, excerpt) | `LoroText` inside the object | inline-only |

The sketch view and text view render one instance per section, stacked; sections far from the viewport are rendered as static HTML and become live editors when they approach the viewport (IntersectionObserver), keeping memory bounded for 300-page works. Within a live section the browser skips the layout of paragraphs off screen (`content-visibility`), except those around the caret and the section's first and last, without which the arrow keys jump ([ADR-0003](../decisions/0003-crdt-loro.md#typing-latency-m00-11a-limit-missed-the-binding-is-the-largest-part-left)). In every editor a key ends the 200 ms after focus in which ProseMirror puts a caret that reaches the start of the document back; otherwise a held arrow key can lose a step on its way through a short section ([ADR-0004](../decisions/0004-editor-prosemirror.md#spike-results-m00-11g-keys-right-after-focus)).

## Sketch schema

- `doc` → `item+`; an empty sketch shows one empty block, which is stored with the first edit
- `item` — attrs: `id` (`blk-…`), `type` (thought | question | claim | pro | contra | evidence | definition | example | quote | formula | todo | note | embed | ink), `checked` (todo), `collapsed`, `derivedTo` (prose ids created from it); content: `line item*`
- `line` — inline content
- `embed` items carry `ref: { type, id }` and render the object summary (debate, derivation, board) read-only with an "Open" action
- `ink` items carry SVG path data from the pen

Nodes, commands and the clipboard's form (nested lists) are our own, without `prosemirror-flat-list`. Each item is drawn as a list of its own whose level and position come from ARIA attributes. No screen reader has read that yet (D-14); should one announce "list, 1 item" for every block, group nodes (`item → line group?`, `group → item+`) take its place, in the editor only ([ADR-0004](../decisions/0004-editor-prosemirror.md#decided-in-m00-11j)).

Typing `# ` … `###### ` at the start of an empty item converts it into a section at that level (a command on the outline, not a node in this document).

Typed markers (SKZ-13): `[?]`, `[!]`, `[+]`, `[-]`, `[>]`, `[=]`, `[e]`, `["]`, `[$]`, `[ ]`, `[~]` followed by Space at the start of an item set its type, using the same mapping as the [vault format](vault-format.md#scholion-markdown); `? ` sets question. Each conversion is its own undo step, so Mod+Z brings back the typed characters.

## Prose schema

Blocks (each with `id`; those with words of their own also with optional `lang` and `derivedFrom: blk-id[]`):

| Node | Notes |
|---|---|
| `paragraph` | main unit; sentences inside are tracked by the ledger |
| `bulletList` / `orderedList` / `listItem` | list items carry IDs |
| `blockquote` | for long quotes; its citation stands at its end like any other |
| `displayMath` | TeX source, optional label (`eqn-…`), numbered |
| `figure` | image attachment (sha256), alt text (required), caption (inline content), label |
| `table` | Tiptap table nodes, caption, label; its commands run on a whole grid only, whose gaps are filled first (ADR-0004, M00-11m) |
| `theorem` | `kind` (definition, theorem, lemma, proposition, corollary, proof, example, remark), optional title, label; contains paragraphs |
| `codeBlock` | language attr; highlighted with Shiki (lazy) |
| `minorHeading` | unnumbered run-in heading inside a section (e.g. "Zwischenergebnis") |

Inline nodes:

| Node | Attrs | Rendering |
|---|---|---|
| `citation` | `refs: CitationRef[]`, `mode: 'normal' \| 'in-text'` | Formatted short citation from citeproc; in note styles a superscript footnote number |
| `footnote` | `id` (`fnt-…`); content `inline*` | Superscript number; popover editor (ProseMirror footnote pattern with nested view) |
| `mathInline` | `tex` | KaTeX; edit popover with source and MathLive |
| `crossRef` | `targetId`, `form: 'number' \| 'number+page' \| 'title'` | Live label ("Abschnitt B.II.1", "Gl. (3)") |
| `noteLink` | `targetId`, `label` | Link chip |
| `termRef` | `termId` | Renders the term; used for first-use expansion in exports |
| `hardBreak` | — | — |

Marks: `bold`, `italic`, `underline`, `strike`, `code`, `link` (href), `highlight`, `sub`, `sup`, `smallCaps`, `lang` (attrs `lang` — for foreign-language spans, drives spellcheck, hyphenation and quotes).

## Input rules (language-aware, never during IME composition)

| Input | Result |
|---|---|
| `$x^2$` | inline math |
| `$$` + Enter (empty paragraph) | display math |
| `> ` at paragraph start | block quote |
| `- `, `* `, `1. ` at paragraph start | lists |
| `"…"`, `'…'` | language-correct quotes ([i18n.md](i18n.md#typography-per-language)) |
| `--` | en dash (setting: off, en dash, em dash) |
| `...` | ellipsis |
| `§ 242`, `Art. 3`, `z. B.`, number + unit | non-breaking spaces inserted |

Every automatic replacement is a separate undo step: Mod+Z right after it restores the typed characters.

## Input methods

An input method composes: its letters are provisional until the author is done with a word or a syllable, on Android with every word. While it does, the browser holds them in one text node of the page, and whatever makes the editor draw that node again breaks the composition off, which can double or garble the word (measured in [ADR-0004](../decisions/0004-editor-prosemirror.md#spike-results-m00-11b-input-methods), M00-11b). Both editors keep these rules:

- Whether the browser composes is read from its events, not from ProseMirror's `view.composing`, which ends at every touch. Keys that belong to a composition reach no keymap.
- Changes that do not come from the author's keys — another device's, an accepted AI change, a repair — wait until the composition is over, before they are written or imported into Loro (`Gate` in `@scholion/core/commands`, M01-02b). The wait has a limit: when the author has not touched the composition for 5 seconds, or after a minute at the latest, however many compositions begin in it, the composition is finished first. Five seconds are longer than most searches for the right characters, and short enough for someone who waits for another device; on Android a composition lasts as long as the caret stays in the word. While nothing waits, a composition lasts as long as it likes.
- A command from a button, a menu or a gesture that changes the text or the structure finishes the composition, keeps its text, and then runs, ahead of the changes that wait, which the author has not seen yet. An editor that does not say within a second that its composition is over is not waited for any longer, until it reports another letter. Collapse and zoom leave it alone.
- Nothing changes the attributes of the block being composed in; a block has its ID before the caret can enter it: one without, as in an empty section or sketch, gets it in the editor when that opens, and Loro learns of it with the first edit.
- One composition is one undo step, however long it takes ([interaction.md](../ux/interaction.md#undo-toasts-and-confirmations)).
- What stands in front of an editor's first text is either selectable or holds neither text nor a `<button>`: markers are unselectable, their buttons elements with `role="button"`, their prefixes generated content, and their glyphs generated content or `aria-hidden` SVG.

## Paste

1. **Own clipboard format** (`application/x-scholion+json`): exact nodes. Within the same project, cut-and-paste keeps IDs and sentence history (it is a move); copy-and-paste creates new IDs with provenance `pasted` and a link to the original.
2. **HTML** (Word, Google Docs, LibreOffice, web): sanitized with DOMPurify, then mapped: paragraphs, lists, emphasis, links, tables, footnotes (Word footnote markup) → footnote nodes. Headings pasted into the text view trigger an inline offer "Create sections from 4 headings?".
3. **Markdown** text (detected by syntax density or Scholion markers): parsed with the Scholion Markdown parser.
4. **Plain text**: paragraphs split on blank lines; in the sketch, lines become items and indentation (tabs, 2–4 spaces, `-`, `*`, `•`, `1.`) becomes nesting.
5. **Identifiers** (DOI, ISBN, arXiv ID, PMID, URL alone on the clipboard): pasted as text plus an inline offer "Add as source".
6. **Images**: stored as attachments, inserted as figure with an alt-text prompt.

## Copy

Writes `text/plain` (clean text, citations rendered), `text/html` (semantic HTML, citations rendered) and `application/x-scholion+json`.

## Node views and interaction details

- Citation chips are atomic for the caret; Backspace selects first, second Backspace deletes. Editing opens the source picker pre-filled.
- Footnote popovers keep focus inside; Esc returns to the marker.
- Math edits in place: the source field (monospace) and the visual editor (MathLive) are both available; the preview updates on every keystroke; invalid TeX shows the error inline without losing the source.
- Figures require alt text; the export check reports missing ones.
- The current sentence can be revealed (subtle underline) when history or variants exist; computed only for the focused paragraph.

## Spellcheck, language and accessibility

- `lang` and `spellcheck` set on the editor root (project content language) and on blocks/marks with overrides.
- No custom spellchecker in the core; optional LanguageTool integration after opt-in (P1).
- Editors expose proper roles and labels (see [../ux/accessibility.md](../ux/accessibility.md)).

## Serialization and tests

- `packages/core` turns what is stored into nested blocks (the JSON of the schemas above) without ProseMirror, for the mirror, exports and AI packs; `packages/markdown` converts that JSON ↔ Scholion Markdown. Golden tests: every node and mark round-trips byte-identically for generated files; tolerant parsing for hand-written files.
- `packages/export` converts ProseMirror JSON → scholarly document model ([export-import.md](export-import.md)).
- Editor tests: Vitest with a headless ProseMirror for commands and input rules; Playwright for typing, IME (Chromium `Input.imeSetComposition`), paste fixtures (Word, Google Docs, LibreOffice HTML captured into `fixtures/paste/`), touch selection on mobile emulation.
