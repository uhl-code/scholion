# Interaction patterns

`Mod` = Ctrl on Windows/Linux, Cmd on macOS/iPadOS. All shortcuts are customizable (Settings → Keyboard) and listed in the shortcut sheet (Mod+/). Shortcuts must not collide with platform text-editing shortcuts or screen-reader keys ([exceptions in the sketch](#sketch)); browser-reserved combinations (Mod+T, Mod+W, Mod+N, Mod+Shift+V) are never used.

## Keyboard map

### Global

| Shortcut | Action |
|---|---|
| Mod+K | Command palette |
| Mod+P | Quick open (sections, notes, sources, objects) |
| Mod+Shift+F | Search everywhere |
| Mod+F | Find in the current section or view; replace row via its toggle (also Ctrl+H on Windows/Linux) |
| Alt+← / Alt+→ (Cmd+[ / Cmd+] on Apple) | Back / forward through visited places; mouse back/forward buttons and the system back gesture do the same |
| Mod+1 … Mod+5 | Sketch, Text, Canvas, Sources, Notes |
| Mod+\ | Toggle split view |
| Mod+Alt+B | Toggle sidebar |
| Mod+Alt+I | Toggle inspector |
| Mod+J | Capture to parking lot (focus stays where it was) |
| Mod+. | Focus mode |
| Mod+S | "Everything is saved" toast with "Name this snapshot" action |
| Mod+E | Export |
| Mod+Shift+C | Copy for AI (context pack of the selection or section) |
| Mod+/ | Shortcut sheet |
| Mod+Z / Mod+Shift+Z | Undo / redo (Mod+Y also redoes on Windows/Linux) |
| F6 / Shift+F6 | Next / previous region ([below](#focus-management)) |
| Esc | Close overlay → leave zoom → leave focus mode (in that order); on a toast, close it alone |
| — | Lock project (encrypted projects): palette "Lock" and project menu; no default shortcut, every candidate collides with browser or system shortcuts |

### Sketch

| Shortcut | Action |
|---|---|
| Enter | New block below (splits at caret) |
| Shift+Enter | Line break inside the block |
| Tab / Shift+Tab | Indent / outdent |
| Backspace at start | Merge with previous block (empty block: delete) |
| Alt+↑ / Alt+↓ | Move block (with children) |
| Mod+↑ / Mod+↓ | Collapse / expand |
| Mod+Shift+. | Zoom into block |
| Mod+Enter | Formulate: send block(s) to text |
| Mod+Alt+1 … 6 | Turn block into section of level 1 … 6 |
| `/` | Block menu |
| `@` | Cite / mention source |
| `[[` | Link note, section or object |
| `#` (inline) | Tag |
| `$` … `$` | Inline formula |
| `[?]` `[!]` `[+]` `[-]` `[>]` `[=]` `[e]` `["]` `[$]` `[ ]` `[~]` + Space at block start | Set block type (same markers as the project files); `? ` alone also makes a question |
| `;;` | Text snippet picker |
| Mod+Shift+↑/↓ | Extend block selection |

The arrow keys with Mod, Alt and Mod+Shift are exceptions from the rule above, kept in M00-11j: in text fields, Cmd+↑/↓ goes to the start and the end on macOS and iPadOS, and Ctrl+↑/↓ (Option+↑/↓ on macOS) goes from paragraph to paragraph. In an outline, moving and folding blocks is the more frequent wish, and ↑/↓ alone go from block to block. In the text view these keys stay the platform's.

### Text

| Shortcut | Action |
|---|---|
| Mod+B / Mod+I / Mod+U | Bold / italic / underline |
| Mod+K (with selection) | Link (palette opens only without selection) |
| Mod+Alt+F | Footnote |
| Mod+Alt+M | Display formula |
| Mod+Shift+H | History of the sentence at the caret |
| Mod+Alt+V | New variant of the sentence at the caret |
| Alt+[ / Alt+] | Previous / next variant |
| Mod+Alt+R | Cross-reference |
| Mod+Shift+M | Comment |
| Alt+F10 | Focus the selection toolbar |
| Space on a focused reference | Peek; Mod+Enter opens, Mod+Shift+Enter opens beside |
| `;;` | Text snippet picker; Tab moves to the next placeholder |

## Slash menu

Opens on `/` at any position (in prose only at the start of an empty paragraph, otherwise inline items only). Shows eight items first, then "More…". Items are searchable in the UI language and in English.

| Group | Items |
|---|---|
| Block types (sketch) | Thought, Question, Claim, Pro, Contra, Evidence, Definition, Example, Quote, Formula, Todo, Note to self |
| Structure | Section (level 1–6), Divider |
| Objects | Dispute, Derivation, Argument (standard form), Board, Note |
| Text (prose) | Heading, Quote, List, Table, Figure, Formula, Code, Theorem/Definition/Proof, Footnote, Cross-reference |
| Templates | Insert section template (e.g. Prüfungsschema) |

Each item shows a one-line description in the UI language. The first eight are question, claim, pro, contra, evidence, definition, todo and section, unless a discipline pack changes them (e.g. law shows "Obersatz" mapped to Claim).

## Pickers

- **`@` source picker:** fuzzy search over author, year, title, citekey; typing a DOI/ISBN offers "Add and cite". After choosing: optional locator field focused (`S.`/`Rn.`/`§` buttons), prefix/suffix fields behind "More". Enter confirms. Multiple sources: `;` in the picker adds another.
- **`[[` link picker:** sections, notes, objects; "Create note '…'" if nothing matches.
- **Command palette:** commands with shortcuts; recent first; context-aware (selection actions on top). Typing `>` filters commands only, `#` sections, `@` sources, `?` help topics.

## Selection and drag and drop

- Text selection inside a block is native. Pressing Mod+Shift+↑/↓ or Shift+click on block markers switches to block selection (blocks highlighted as a whole).
- Drag handles appear on hover/focus (desktop) and on long-press (touch). Keyboard drag: Mod+Shift+D picks up the block, arrows move a drop indicator, Enter drops, Esc cancels; announced via a live region.
- Drop targets: between blocks (indicator line with indentation preview), onto a section in the sidebar (moves to end of that section), onto the canvas (reference card), onto the text (Formulate).
- Files from outside can be dropped anywhere (APP-21): PDF → new source with attachment, image → figure, `.bib`/`.ris`/CSL-JSON → library import, `.md`/`.docx` → import offer, `.scholion` → open project. One full-window target names what will happen.
- Moving a section moves its sketch, prose and subsections; numbering updates instantly.

## Touch gestures

| Gesture | Where | Action |
|---|---|---|
| Swipe right / left on a block | Sketch | Indent / outdent (with a haptic tick in the native shells, [design-system.md](design-system.md#imagery-app-icon-and-sound)) |
| Long press | Block, paragraph | Context menu (type, move, history, AI, delete) |
| Long press | Section in the outline | Menu (rename, add a subsection, move up, move down, delete) |
| Long press + drag | Block, section in the outline | Move |
| Two-finger tap | Anywhere | Undo (iPadOS convention); three-finger swipe follows OS undo where available |
| Pinch | Canvas, PDF | Zoom |
| Edge swipe from left | Tablet | Open sidebar |

Gestures must not conflict with OS back/forward navigation; the horizontal block swipe starts only after 12 px of clearly horizontal movement and never from the screen edge.

## Mobile keyboard accessory bar

Shown above the on-screen keyboard while editing: Indent, Outdent, `/`, `@`, Undo, Redo, Move up, Move down, Hide keyboard. In text view: Bold, Italic, Footnote, `@`, Formula, Undo, Redo, Hide keyboard. The bar respects safe areas and does not cover the caret line.

## Pen

- Canvas: pen draws ink strokes (pressure, tilt where available); finger pans; a toggle allows finger drawing.
- Ink blocks in the sketch: a block type that holds a small drawing (e.g. a quick diagram); exported as SVG/PNG.
- Handwriting-to-text in text fields relies on the OS (e.g. iPadOS Scribble); test that the editor accepts it.

## Undo, toasts and confirmations

- One undo stack per project and view context; structural operations are single undo steps; typing is undone a word at a time, and a pause of 500 ms, typing at another place or another device's change in the same section also ends a step; what an input method composes in one go is one step, however long it takes.
- Destructive actions (delete block with children, delete section, remove source) happen immediately and show the toast "Deleted" with the action "Undo" for 8 s, unless a dialog opens before ([components.md](components.md#toast)); the toast is reachable by keyboard (F6 cycles regions).
- Confirmation dialogs only for irreversible actions: emptying trash, deleting a project permanently, discarding an experiment, overwriting a file outside the app.
- Undo after sync: undo only reverts the local user's own operations. Text that two devices deleted and both bring back stands twice; the app does not remove one unasked (ADR-0003, M00-11f).

## Navigation history

- In-app navigation uses the router history (TanStack Router, `apps/web/src/routes.ts`; the links of React Aria's components go through it), so browser back/forward, Alt+←/→, Cmd+[ / ], mouse buttons and the Android back gesture move between visited places; the desktop app binds the same keys.
- History entries: view changes, section and object opens, link and cross-reference jumps, search results. Typing and scrolling are not entries; the scroll and caret position of each entry are restored.
- After a jump of more than one screen, a chip "Back to …" appears at the bottom for 8 s (touch-friendly; also announced politely).

## Saving and status

- Autosave is always on. The save indicator shows: saved (quiet dot), saving (brief pulse), offline-but-saved, problem (with action). Mod+S shows "Everything is saved" and offers naming a snapshot.
- Never show "Unsaved changes" prompts on leaving.

## Focus management

- Opening an overlay moves focus into it; closing returns focus to the trigger.
- After moving a block via keyboard, focus stays on the moved block.
- Skip links: "Skip to editor", "Skip to outline".
- Region cycling: F6 / Shift+F6 cycles sidebar, main, inspector, toasts, and an open dialog or list instead of the page that it makes inert. A region gets the focus where it had it last, otherwise on the whole of it, with a ring; the bar is in no region, and from there F6 begins with the first. Where the focus is nowhere, F6 goes to an open toast first. With nowhere to go, F6 stays with the browser. A region is marked with `REGION` from `packages/ui` (`regions.ts`); `AppFrame` listens to the keys. React Aria's landmarks are not used for it, because they lead into an inert page.

## Text input, IME and performance

- No input rules or autocorrections fire during IME composition (CJK, Korean, dictation); they run after `compositionend`. A button of the accessory bar or a swipe keeps the word being composed ([editor.md](../tech/editor.md#input-methods)).
- Smart typography never changes text inside code, math or URLs.
- Perceived latency: the editor adds at most 8 ms to what the browser needs for a keystroke ([quality.md](../tech/quality.md#performance-budgets)); structural operations < 100 ms; anything slower shows progress inline.
