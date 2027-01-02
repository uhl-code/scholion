# Onboarding and help

Goal: anyone can see the app and start immediately, then discover more features one by one. Learning happens by doing; help appears where it is needed ([../product/research-foundations.md](../product/research-foundations.md), finding 14).

## First run

1. The app shell renders instantly. While the storage and CRDT engines load in the background, the first-run page is already editable; keystrokes go into an in-memory buffer that is flushed into the project as soon as the engine is ready (see [../tech/architecture.md](../tech/architecture.md#instant-start)).
2. The page shows one large line with a visually hidden label and the placeholder **"What question should this work answer?"** / **"Welche Frage soll die Arbeit beantworten?"**. On desktop the caret is already in the line; on touch devices the line is visibly ready and the keyboard opens on tap.
3. Below it, three quiet text buttons: **Templates and examples** (one gallery), **Import existing work** (Word, Markdown, Obsidian, BibTeX/Zotero, archive), **60-second tour**. They disappear after the user has created three blocks or dismissed them. Until the app is complete, each button appears with the feature it leads to (import of an archive: M01-17b; templates, examples and tour: M10), never as a placeholder.
4. The UI language is detected from the browser; a small "Language: Deutsch" control is visible on the first-run page only (and always in settings).
5. Enter saves the question into the brief, the line settles into the header, and the first bullet appears with the caret in it.
6. Network features stay off until first needed; then one inline question appears where the action happens, e.g. "Look up this DOI online? Only the DOI is sent to doi.org." — **Allow** / **Not now**. The answer is remembered per service.
7. **iOS/iPadOS in a Safari tab** (not installed): after the project has 10 blocks or after 2 minutes of work, an inline notice explains the 7-day data rule and shows the three steps to add the app to the Home Screen, plus "Move my project" (archive export → import in the installed app, because the installed app has separate storage). Never modal.
8. No account, no consent banner (nothing is tracked), no newsletter, no rating prompt — ever.

## The 60-second tour

Interactive, five steps, each completed by doing the real action. "Skip tour" is always visible; the tour can be resumed from Help. It runs in a temporary project that is deleted at the end unless the user chooses to keep it.

| Step | Instruction (EN) | Anweisung (DE) | Completes when |
|---|---|---|---|
| 1 of 5 | Write a thought and press Enter. | Einen Gedanken schreiben und Enter drücken. | A new block exists |
| 2 of 5 | Press Tab to place it under the previous thought. On touch: swipe right on the line. | Tab drücken, um ihn unter den vorigen Gedanken zu ordnen. Am Touchscreen: auf der Zeile nach rechts wischen. | A block is indented |
| 3 of 5 | Type / and choose "Claim". | / tippen und „Behauptung“ wählen. | A block has type claim |
| 4 of 5 | Type @ and pick the example source — or paste a DOI. | @ tippen und die Beispielquelle wählen — oder eine DOI einfügen. | A citation exists |
| 5 of 5 | Press Ctrl+2 (Cmd+2) or tap "Text" to see where the formulated text will live. | Strg+2 (Cmd+2) drücken oder „Text“ antippen: Hier entsteht der ausformulierte Text. | View switched |
| Done | That's the core. Everything else is in the command palette (Ctrl+K) and behind /. | Das ist der Kern. Alles Weitere steckt in der Befehlspalette (Strg+K) und hinter /. | — |

Shortcut labels adapt to the platform (Cmd on Apple devices).

## Just-in-time hints

Rules: each hint appears at most once, at most one hint per session, next to the element it explains, dismissible with Esc, and all hints can be turned off in settings. Hints never interrupt typing (they wait for a pause of 2 s).

| ID | Trigger | Hint (EN) |
|---|---|---|
| H1 | Third indent done with the mouse | Tab indents, Shift+Tab outdents. |
| H2 | 20 sketch blocks in a section with no text yet | Ready to formulate? Select blocks and press Ctrl+Enter. |
| H3 | First pasted DOI, ISBN or URL | Add this as a source? |
| H4 | First claim older than 5 minutes without a source | A claim is easier to defend with a source. Type @ to cite. |
| H5 | First continuous 45-minute session | A stray thought? Ctrl+J parks it without leaving this text. |
| H6 | Two blocks starting with "Ansicht"/"View"/"Position" in one section | Try / → Dispute to compare positions side by side. |
| H7 | First export | Run the submission check before exporting? |
| H8 | First copied AI pack | Paste the AI's answer here to review its proposals. |
| H9 | First time a sentence is edited heavily (≥ 5 versions) | Earlier versions are kept. Ctrl+Shift+H shows them. |
| H10 | End of the first session longer than 30 minutes in an unencrypted project | Protect this project with a passphrase? Then only you can read it. |

## Example projects

Three examples ship with the app ([../../fixtures/samples](../../fixtures/samples)) and open as editable copies:

- **Law (German):** robbery vs. extortion by force — the *Vermögensverfügung* dispute, with Gutachten structure, a complete Meinungsstreit and German legal citations.
- **Natural sciences (English):** escape velocity — a justified derivation, a scientific controversy (dark matter vs. modified gravity) and DOI-based sources.
- **Humanities (German):** the Fischer controversy on responsibility for the First World War — positions, sources, a short essay draft.

Example sources are marked as test data where details must be verified before scholarly use. The examples and the content of templates are CC0, so users may build their own work on them without credit ([ADR-0013](../decisions/0013-cc0-samples-and-templates.md)).

## Template gallery

A list grouped by discipline (left) with a preview of outline, prompts and export preset (right); searchable; "Blank" first. Choosing a template applies outline, discipline pack, numbering, citation style and export preset; everything stays editable. See [../product/discipline-packs.md](../product/discipline-packs.md).

## Help center

- In-app, offline, localized Markdown articles, searchable from the palette with `?`.
- Articles: Getting started · Sketch and outline · Text · Sources and citations · Disputes · Derivations · Canvas · Notes · Versions and variants · Checks · Export · Working with AI · Sync and backup · Keyboard shortcuts · Privacy · Troubleshooting (storage, Safari, import errors).
- Shortcut sheet with Mod+/.
- "Report a problem" composes a local diagnostic text (app version, browser, settings without content) for the user to copy into an issue or e-mail — nothing is sent automatically.

## What's new

After an update, the save indicator area shows one quiet line "Updated to version x.y — what's new" for the rest of the session. Clicking opens a short list of user-facing changes in the UI language.

## Usability test protocol

Run before the public beta (after M07) and before 1.0 (after M10), with at least five first-time users per round from at least two disciplines, on a phone and a laptop. Obtain consent; record only notes unless participants agree to screen recording.

| Task | Device | Target time | Success |
|---|---|---|---|
| T1 Create a project, write the research question and five thoughts on two levels | Phone | < 3 min | Unaided |
| T2 Add a source by DOI and cite it in a block with a page pinpoint | Phone | < 2 min | Unaided |
| T3 Formulate one section from its sketch and write two sentences | Laptop | < 3 min | Unaided |
| T4 Restore an earlier version of a sentence | Laptop | < 1 min | Unaided |
| T5 Export the project to Word | Laptop | < 1 min | Unaided |

Pass criteria: ≥ 80 % of tasks completed unaided across participants, SUS ≥ 80, no critical issue (data loss, stuck state, unreadable text). Findings are filed by severity and linked to feature IDs.
