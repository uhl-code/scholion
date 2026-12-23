# M01 — Sketch

**Goal:** a calm, fast outliner that already helps people think a work through: first question, structured thoughts, sections with key statements, safe local storage — on every device.

**Feature IDs:** APP-01…04, APP-06…10, APP-12, APP-14, APP-16, APP-17, SKZ-01…09, SKZ-13, VER-01, FOC-02, STO-01…02, STO-04, EXP-13 (archive), ENC-01…04, HELP-01, PLT-01.

**Specs:** [data model](../tech/data-model.md), [editor](../tech/editor.md#sketch-schema), [layout](../ux/principles-and-layout.md), [interaction](../ux/interaction.md), [onboarding](../ux/onboarding-and-help.md#first-run), [vault format](../tech/vault-format.md) (mirror generator, read-only here), [encryption](../tech/encryption.md).

## Tasks

- [ ] **M01-01 Core schema.** zod schemas and Loro layout for meta, brief, outline (tree with trash and nursery nodes; a new section is born under the nursery node with its `born` record and moved to its place, data-model.md invariant 6), sketch containers; ID generator; invariants 1–3 and 6 as property tests; decide when withdrawn sections (creation undone) and deleted sections without `deletedAt` (M00-10e) are purged, since they carry no date, and what "holds more than it was born with" covers once sections have sketch and prose content.
- [ ] **M01-02 Command bus.** Named commands with origin, Loro transactions, undo manager (local peer, one undo group per command and per typing step instead of Loro's merge interval, the undo callbacks owned by the command layer, M00-11f; excluded origin for the app's own commits, steps that change nothing passed over, sections moved out of withdrawn ones after every undo and redo and every import of updates; ADR-0003, M00-10c and M00-10e; the origin of an excluded commit set before every write, because some reads commit what is pending; a hook through which a step carries cursors, for the ledger in M04; whether a text diff that only restates marks counts as a change; a Loro trap ends the document's instance — stop writing it, reopen it from storage, and tell the user in a localized notice that the undo history is gone; data-model.md, M00-10d; imports and commands without a key wait for or finish a running composition, with a limit to the wait, and a composition is one undo step; [editor.md](../tech/editor.md#input-methods), M00-11b); first commands: project, brief, outline, sketch block operations.
- [ ] **M01-03 Persistence.** Update-file writer (debounce 300 ms / max 1 s), snapshot writer, loader with checksum verification and report, which moves sections out of withdrawn ones after importing, as every import does (data-model.md invariant 6, M00-10e); reload restores exactly; kill-during-write tests.
- [ ] **M01-04 Instant start.** First-run question line usable before Loro loads; buffer commit; budgets for first keystroke verified in the perf test.
- [ ] **M01-05 First run.** Question line, settle animation (reduced-motion aware), first bullet, the three quiet text buttons (templates and examples / import / tour wired to placeholders until M10), language control.
- [ ] **M01-06 Outliner editing.** Sketch editor per ADR-0004: Enter, Shift+Enter, Tab/Shift+Tab, Backspace merge, arrows across blocks and sections (a held arrow key included, ADR-0004, M00-11g), Alt+↑/↓ move with children, collapse/expand, zoom with breadcrumb, Esc; the tests with an input method from M00-11b, extended by the `/` menu ([editor.md](../tech/editor.md#input-methods)). `pnpm budgets:check` also checks the 300 KB budget for JavaScript including the sketch editor ([quality.md](../tech/quality.md#performance-budgets)).
- [ ] **M01-07 Block types.** Types, markers (SVG glyph set per [design-system.md](../ux/design-system.md#block-type-markers)), `/` menu (eight first, then more), shortcut mapping, typed markers `[?]` … (SKZ-13), screen-reader prefixes.
- [ ] **M01-08 Sections.** `# ` input rule and Mod+Alt+1…6; numbering schemes (decimal, legal-de, fr, roman) in `core`; sidebar outline tree (ARIA tree) with status dots; drag sections; status, target words, key statement editing; empty-section prompt.
- [ ] **M01-09 Brief header.** Question, thesis, constraint chips (deadline, word/page limit, style placeholder, template placeholder) with inline editors.
- [ ] **M01-10 Selection and drag.** Block selection mode, multi-select bulk actions, drag and drop (mouse, touch long-press, keyboard drag mode with live-region announcements), drop on sidebar sections.
- [ ] **M01-11 Paste into sketch.** Lists from Word/Docs/Markdown/plain text become nested blocks; identifiers trigger "Add as source" placeholder (wired in M03).
- [ ] **M01-12 Parking lot and inbox.** Mod+J capture overlay that keeps focus; sidebar list; drag into sections.
- [ ] **M01-13 Command palette and quick open.** Mod+K and Mod+P with fuzzy search, context actions, shortcuts shown; `>`, `#`, `?` prefixes.
- [ ] **M01-14 Projects.** List, create, rename, duplicate, archive, delete to trash (30 days), last opened first; "Where was I?" card (FOC-02).
- [ ] **M01-15 Mobile ergonomics.** Keyboard accessory bar, swipe indent/outdent, long-press context menu, bottom navigation, safe areas, viewport resizing with the on-screen keyboard. Starts from the defects found on the devices in M00-11d ([ADR-0004](../decisions/0004-editor-prosemirror.md#spike-results-m00-11d-outliner-by-touch-on-the-devices)): the bar jitters or hides while scrolling, the page jumps back to the caret, a tap after a swipe is lost, a zoomed page cannot be panned.
- [ ] **M01-16 Data safety.** Data-safety indicator and panel (location, persistence, last backup), Safari-tab notice and "Move my project" (STO-04), private-window notice.
- [ ] **M01-17 Archive export/import.** `.scholion` archive with protections; import as new or copy; mirror generator for sketch and brief included in archives.
- [ ] **M01-18 Settings, themes and appearance panel.** Minimal searchable settings: language, theme, writing font and size, line length, hints placeholder, keyboard shortcut list; the "Aa" appearance panel with live preview (APP-17).
- [ ] **M01-19 Deep links.** Routes for project, section, view; reload returns to the same place.
- [ ] **M01-20 E2E and accessibility.** Scenarios 1, 2 of [quality.md](../tech/quality.md#core-end-to-end-scenarios) on three viewports; keyboard-only outline editing; axe clean; pseudo-locale screenshots.
- [ ] **M01-21 Performance.** 2,000-block sketch: typing p95 ≤ 16 ms; move a section with 500 blocks ≤ 100 ms.
- [ ] **M01-22 Encrypted projects (ENC-01, ENC-02, ENC-04).** "Protect with passphrase" at creation (under "More options") and in project settings; app setting "Encrypt new projects"; passphrase strength estimate and suggestion; recovery key shown once and confirmed; every stored file, backup and archive encrypted through `packages/crypto`; recent-projects list without titles; turning encryption on and off with the notices from [encryption.md](../tech/encryption.md#turning-encryption-on-enc-01-enc-02). *Done when:* e2e scenario 12 of [quality.md](../tech/quality.md#core-end-to-end-scenarios) passes on three viewports, including the byte scan; `ENC-01 a project known as encrypted never opens or writes plain files`, with `scholion.json` changed, `keys.json` removed and plain files added ([why](../tech/encryption.md#encrypted-project-folder)).
- [ ] **M01-22a Back, forward and workspace memory (APP-14, APP-16).** Router-based history with scroll and caret restore, "Back to …" chip, per-device restore of view, panes, collapsed sections and inspector tab. *Done when:* e2e: jump via quick open, go back with Alt+← and the browser button, reload — position identical.
- [ ] **M01-23 Lock and auto-lock (ENC-03).** Lock screen, "Lock now" in menu and palette, auto-lock after inactivity (default 30 min), all tabs lock together, memory cleared on lock, unlock with passphrase or recovery key, change passphrase. *Done when:* lock flows pass keyboard-only and the automated semantics checks (roles, names, announcements in live regions; the manual screen-reader check is due before releases, D-14); unlock ≤ 1.5 s on the reference phone.

## Demo script

1. iPad, installed app: write the question for a seminar paper, then 30 thoughts on three levels with swipe gestures and the accessory bar. Turn two into questions and one into a claim via `/`.
2. Laptop: create sections A., B. with I./II. (legal numbering), drag thoughts into them, set key statements, collapse, zoom.
3. Capture three stray thoughts with Mod+J while writing. Reload; everything is there. Go offline; keep working.
4. Export an archive on the laptop, import it on the phone.
5. Protect a project with a passphrase and save the recovery key. Lock it, unlock it with the recovery key, and look into an exported archive: no readable text.

## Exit criteria

- A first-time user structures 30 thoughts in under three minutes on a phone without help (informal test with two people).
- No data loss in crash tests; budgets met; axe clean; en and de complete.
