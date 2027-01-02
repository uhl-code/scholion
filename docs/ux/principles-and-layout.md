# UX principles and layout

## Principles

1. **The page is the interface.** Content fills the screen; controls appear on intent (hover, focus, selection, `/`, `@`). No permanent toolbars in the writing area.
2. **One primary action per view.** Each view has one obvious thing to do; everything else is one step away (palette, context menu, inspector).
3. **Nothing blocks.** No modal on first run, no confirm dialogs for reversible actions (undo toast instead), no forced choices. Modals only for what [components.md](components.md#dialog-and-sheet) lists; destructive actions ask only where nothing can undo them (emptying the trash).
4. **Same object, same look.** A source chip, a debate embed or a note link looks identical in sketch, text, canvas and inspector.
5. **Progressive disclosure in four levels.** (0) question and bullets; (1) block types, sections, `@` sources, text view; (2) debates, derivations, canvas, notes; (3) versions, variants, checks, exports, AI packs; (4) settings, sync, MCP. Level-2+ features are discoverable through `/`, the palette and hints, never shown all at once.
6. **Keyboard-first, touch-native, pen-aware.** Every action has a keyboard path; touch targets ≥ 44 × 44 px; pen input works on the canvas and in ink blocks.
7. **Calm feedback.** Status is shown, not announced: a quiet save indicator, no pop-ups for success, toasts only when an action can be undone, has failed, or leaves nothing else to see of it (such as a dialog that closes).
8. **Never lose input.** Errors never discard what the user typed; failed operations keep their input for retry.
9. **Teach in place.** Placeholders are metacognitive prompts; hints appear next to the thing they explain.
10. **Respect the platform.** Native scrolling, text selection, context menus where expected, system fonts for scripts we do not ship, safe areas on phones, Dynamic Type/OS text scaling.
11. **Remember and forgive.** The app remembers where the user was and how they like to work, takes them back with one gesture, and accepts imprecise input (paste anything, drop anything, type `[?]` or use the menu).

## Information architecture

```
Projects (list)
└── Project
    ├── Sketch        (outline of the whole work; default view)
    ├── Text          (prose of all sections, continuous)
    ├── Split         (sketch | text for the current section)
    ├── Canvas        (boards)
    ├── Sources       (library, excerpts, PDF reader)
    ├── Notes         (atomic notes, backlinks)
    ├── Objects       (disputes, derivations, glossary)
    ├── Checks        (findings)
    ├── History       (snapshots, compare, experiments, deleted sentences)
    └── Inbox / Parking lot / Trash
Overlays: command palette, quick open, search, export, AI pack, review changes, settings, help
```

Views are switched with Mod+1 … Mod+5 (Sketch, Text, Canvas, Sources, Notes), Mod+\ for split, or the view switcher. The current section is kept when switching views.

## Breakpoints and layouts

| Name | Width | Layout |
|---|---|---|
| Phone | < 600 px | Single column with the sidebar over it on demand, top bar, bottom navigation, keyboard accessory bar while editing |
| Tablet | 600–1023 px | Single column with the sidebar over it on demand; split view in landscape ≥ 900 px |
| Desktop | 1024–1439 px | Sidebar (264 px, collapsible), main, inspector (340 px, toggle) |
| Wide | ≥ 1440 px | Sidebar, main (or split), margin rail and inspector together |

Heights below 500 px (landscape phones, split-screen) hide the bottom navigation while the keyboard is open.

### Phone

```
┌───────────────────────────────┐
│ ◧ Hausarbeit Strafrecht   ● ⌕│  top bar: outline, project title, save indicator, search/palette
├───────────────────────────────┤
│ Welche Frage soll die Arbeit   │  brief header (question in text serif)
│ beantworten?                   │
│                                │
│ A. Strafbarkeit des T          │  section heading (numbered)
│   • Raub, § 249 StGB?          │  sketch blocks
│     ? Zueignungsabsicht …      │
│   • Räuberische Erpressung …   │
│                                │
├───────────────────────────────┤
│ ⇥  ⇤  /  @  ↶  ↷  ▲  ▼   ⌄   │  keyboard accessory bar (only while editing)
├───────────────────────────────┤
│ Skizze  Text  (＋)  Quellen Mehr│  bottom navigation; ＋ = capture a thought; before M02: Skizze (＋) Mehr
└───────────────────────────────┘
```

### Desktop

```
┌──────────┬──────────────────────────────────────────┬─────────────┐
│ Projekt ▾│  Skizze  Text  Leinwand  Quellen   ⌘K  ● │             │
│          ├──────────────────────────────────────────┤  Inspector  │
│ Gliede-  │                                          │  (selection │
│ rung     │   Welche Frage soll die Arbeit           │   context:  │
│ A.       │   beantworten?                           │   sources,  │
│  I.      │                                          │   history,  │
│  II.  ◐  │   A. Strafbarkeit des T                  │   notes,    │
│ B.    ○  │     • …                                  │   AI)       │
│          │                                          │             │
│ Eingang 3│                                          │             │
│ Parkplatz│                                          │             │
└──────────┴──────────────────────────────────────────┴─────────────┘
```

The sidebar shows the outline (with status dots: ○ open, ◐ drafted, ● done), inbox and parking lot counts, and objects. The top bar holds the view switcher, the palette trigger and the save indicator. The inspector opens on demand (Mod+Alt+I) and shows context for the current selection.

### Text view with margin rail

```
        ┌─────────────────────────────────────────┐ ┌──┐
 Rn. 12 │ Fraglich ist, ob T den Tatbestand der    │ │◷3│  versions (3)
        │ räuberischen Erpressung verwirklicht     │ │❝2│  sources (2)
        │ hat.¹ Dafür müsste …                     │ │✦ │  AI-suggested sentence
        └─────────────────────────────────────────┘ └──┘
```

Left of the column: Randnummern (when enabled). Right: the margin rail ([design-system.md](design-system.md#signature-element-the-margin-rail)). On phones the rail collapses into a small marker after the paragraph; tapping it opens the details sheet.

## Views

### Sketch (default)

- Top: brief header — question (large text serif), thesis (if set), constraint chips (deadline, limit, style). Each chip opens an inline editor.
- Body: sections as numbered headings; under each, the sketch blocks. A block row = drag handle (on hover/focus) · type marker · content · trailing info (citation count, status).
- Typing `# ` at the start of an empty block turns it into a section (number of `#` = level); `/section` does the same.
- Clicking a block's marker zooms into it (breadcrumb at top, Esc to leave).
- Empty project: only the question line and one empty bullet. Empty section: placeholder "Was soll dieser Abschnitt zeigen?" / "What should this section establish?" (prompts for the key statement).

### Text

- All sections in order, continuous, virtualized per section. Section headings are part of the outline (editing a heading renames the section).
- Empty section text: placeholder offers "Formulate from sketch (Mod+Enter)" when the sketch has blocks.
- Word count per section at the end of each section, quietly.

### Split

- Left: sketch of the current section; right: text of the same section. Scrolling one side moves the other to the same section.
- Dragging blocks from left to right = Formulate. The single orchestrated motion moment lives here ([design-system.md](design-system.md#motion)).

### Canvas

- Infinite board; tools: select, card, connect, pen, frame. Minimal floating toolbar bottom-centre on touch, left on desktop.
- Dragging a block, note, source or section from the sidebar onto the board creates a reference card.

### Sources

- Left: library list (search, filters, sort); right: detail (metadata, excerpts, where cited); optional third pane: PDF reader.
- Adding: one input that accepts DOI, ISBN, PMID, arXiv ID, URL, BibTeX/RIS text, or a title for manual entry.

### Notes, Objects, Checks, History, Inbox

- Notes: list + editor + backlinks.
- Objects: disputes, derivations, glossary in their structured editors ([../tech/thinking-tools.md](../tech/thinking-tools.md)).
- Checks: grouped findings with "Go to" and quick fixes; mute per rule.
- History: snapshots timeline, compare picker, experiments, deleted sentences.
- Inbox/Parking lot: list with drag-to-section and "move to …".

## Comfort

Small things that save steps every day. Specified in [interaction.md](interaction.md) and [components.md](components.md); features APP-14 … APP-21, SKZ-13, TXT-20, TXT-21.

- **Back and forward** (APP-14): every jump — link, cross-reference, search result, quick open — is a history entry. Browser and OS conventions work: back button and gesture, Alt+←/→, Cmd+[ / ], mouse buttons. After a jump a small chip "Back to A. II. 1." stays for 8 s.
- **Workspace memory** (APP-16): per project and device the app restores view, split, pane widths, scroll and caret position, collapsed sections and the inspector tab.
- **Appearance in one tap** (APP-17): the "Aa" button (on phones More → Appearance) sets theme, text size, line spacing, line length, writing font and density with live preview.
- **Peek** (APP-15): hover or long-press a citation, cross-reference, link, term or footnote to see it without leaving the text; "Open beside" puts it into split view.
- **Selection toolbar** (APP-20): formatting, cite, footnote, comment and "Copy for AI" appear above selected text — the only toolbar in the writing area, and only on intent.
- **Find and replace** (TXT-21) across a section or the whole project, as one undoable step.
- **Text snippets** (TXT-20): recurring phrases such as "Fraglich ist, ob …" with placeholders, from discipline packs and the user's own collection, inserted with `;;`.
- **Typed markers** (SKZ-13): `[?]`, `[+]`, `[-]` … at the start of a block set its type — the same notation as the project files.
- **Drop anything** (APP-21): PDFs become sources, images become figures, `.bib` files are imported, `.scholion` files open.
- **Capture from anywhere**: Mod+J in the app, the capture button on phones, a system-wide shortcut in the desktop app (APP-18), the share sheet on mobile.

## Inspector

Tabs adapt to the selection. Never more than five tabs:

| Selection | Tabs |
|---|---|
| Sentence / paragraph | History · Sources · Comments · Origin · AI |
| Sketch block | Details · Sources · Links · AI |
| Section | Info (status, budget, key statement) · Sources · Checks · AI |
| Source | Metadata · Excerpts · Cited in |

## Empty, offline and error states

- **Empty states invite action** with one primary button and one prompt; never an illustration-only screen.
- **Offline**: no banner unless an action needs the network; then the action explains "Needs internet — will work again when online" and keeps the input.
- **Storage at risk** (non-persistent, Safari tab, quota near full by the app's own count, [storage-sync.md](../tech/storage-sync.md#persistence-and-browser-realities)): calm notice in the [data-safety panel](components.md#data-safety-panel), once also in the page, with the one action that fixes it.
- **Errors** state what happened and what to do, in the interface voice, without apology ([design-system.md](design-system.md#voice-and-microcopy)). Technical details are behind "Details" and copyable for bug reports.
- **Crash recovery**: an error boundary per view; the document stays intact; "Reload view" restores state from storage.
- **Locked** (encrypted projects): a calm lock screen with one passphrase field, passkey and recovery-key options, and no project content ([../tech/encryption.md](../tech/encryption.md#unlocking-and-locking-enc-03)).
