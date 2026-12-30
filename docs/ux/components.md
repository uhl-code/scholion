# Components

Specifications for the building blocks of the interface. Foundations (tokens, type, motion): [design-system.md](design-system.md). Visual target: [reference screens](reference/index.html).

All interactive components are built on React Aria Components and styled only with tokens. Each one built from M00-06 on exists in `/dev/gallery` with every state — default, hover, focus-visible, pressed, selected, disabled, loading, error — in light, dark and high contrast, LTR and RTL, at 100 % and 200 % text size. Sizes below are desktop (pointer) / touch.

## App shell

### Top bar

- Height 48 / 52 px plus safe area; background `gesso`; the page surface below provides the edge. Where bar and page have the same colour — high contrast and forced colours — `bar-border` draws it, inside the height, so that no theme changes a size.
- Left: sidebar toggle (when collapsed) and the project title as a menu button (`ui-body`, 500; long titles truncate with ellipsis, full title in the menu).
- Centre: the **view switcher** (segmented control, see Controls) — on phones replaced by the bottom navigation.
- Right: **command field** — a quiet field "Search or run a command" with the keycap `Ctrl K` / `⌘ K` (width 240 px, collapses to an icon below 1100 px), the **appearance button** ("Aa"), the **save indicator**, and the inspector toggle.
- While no project is open (first run), the bar holds the app mark (22 px) and the name at its start and the language choice at its end; index.html paints mark and name before the app has loaded, in the same places. The save indicator joins once something can be saved. When a newer version of the app waits, a quiet button "Update app" with the icon `circle-arrow-up` stands before the language choice (M00-07a, PLT-05). Where the bar has less than 35 rem for its content (a phone, or a larger window with large text) it is the icon alone, called "Update available", which opens a menu with "Update app": no finger ever sees what an icon is called, and a press by mistake must not reload the page. It takes free room, so nothing moves in English and German at the usual size of text; with larger text or longer words on a phone the bar may gain a line. A status that only screen readers meet says it once, also while a list or dialog is open. The word is "update", not "version", which in this app means the earlier state of a sentence ([glossary.md](../product/glossary.md)). In a window lower than 30 rem — a phone held sideways, or text at twice its size — the bar scrolls away with the page instead of covering most of it; elsewhere the page scrolls a focused element out from under it (`scroll-padding`). Where a long label does not fit beside the name — large text on a small phone — the controls take a line of their own.
- Focus mode hides the top bar; moving the pointer to the top edge or pressing Esc reveals it.

### Sidebar (outline)

- Width 264 px, resizable (220–360), collapsible (Mod+Alt+B); overlay on tablets with a `scrim`.
- Sections: project switcher row, outline tree, objects (disputes, derivations, boards), notes shortcut, inbox and parking lot with counts.
- **Tree item**: 30 / 44 px; indentation 16 px per level; number in `ink-muted` tabular figures, title in `ink` `ui-body`; status glyph at the end (○ open, ◐ drafted, ● done; each with a text label for screen readers); word count on hover as `ui-caption`.
- Current section: `selected` background, 4 px radius, number and title in `ink`. Drop target while dragging: `lapis-wash` and a 2 px `lapis` insertion line.
- Keyboard: arrow keys navigate, Enter opens, F2 renames, Alt+↑/↓ moves, Tab leaves the tree.

### Inspector

- Width 340 px (300–480), on demand (Mod+Alt+I); on tablets a side sheet, on phones a bottom sheet, which stops at 50 % and 92 % of the window, so that the text above it stays in view. It takes nothing away from the page, so it is no `Dialog`.
- Header: context title (e.g. "Satz in A. II. 1.") and close button. Tabs as an underline tab list (at most five, see [principles-and-layout.md](principles-and-layout.md#inspector)).
- Content uses `ui-small` and `ui-body`; sentence versions and diffs use the writing font at 15 px so they read like the text they belong to.

### Bottom navigation (phone)

- Height 56 px plus safe area; five slots: Sketch, Text, **Capture** (centre, `lapis` glyph in a 44 px circle of `lapis-wash`), Sources, More.
- Capture opens a one-line sheet that saves to the parking lot; the sheet's field is focused, Enter saves, the sheet stays open for the next thought until swiped down.
- Hidden while the on-screen keyboard is open; the keyboard accessory bar takes its place.

### Save indicator

- A 16 px glyph with a hidden live label; states: saved (quiet dot in `ink-faint`), saving (dot pulses once, 240 ms), offline but saved (dot with a small slash), problem (`rubric` dot plus a short text button "Fix").
- Click opens the data-safety popover: where data is stored, persistence, last backup, encryption state, "Export archive now".
- Occupies a fixed 24 px slot, so state changes never move neighbours.

## Writing surfaces

### Brief header

- The question in `write-question`, `text-wrap: balance`, max 24 ch per line from 600 px on (no limit on phones); below it the thesis in `write-body` `ink-muted` (if set) and a row of chips: deadline, length limit, citation style, template.
- Chips are 28 / 36 px, `ui-small`, `line` border, 4 px radius; clicking opens an inline editor in a popover.
- Empty state: the visually labelled field with placeholder "What question should this work answer?" in `ink-muted`. Until M01-04 and M01-05 the first page shows the question as its heading, not as a field, because the app could not keep what someone types, and says so below it, where the three quiet buttons will be.

### Section heading

- `write-h1` … `write-h4` by level; number in `ink-muted` tabular figures followed by an en space; status glyph and word count appear on hover or focus at the right edge (`ui-caption`).
- The key statement sits directly below in `write-body` italic `ink-muted` with the label "Kernaussage" visually hidden; empty: placeholder "What should this section establish?".

### Block row (sketch)

- Anatomy: drag handle (appears on hover/focus, 16 px, left of the glyph) · type glyph column (24 px) · content (`write-sketch`) · trailing meta (citation count, todo state) in `ui-caption`.
- Height ≥ 34 / 44 px; children indent 24 px with a 1 px `ink-faint` thread line at 30 % opacity, which darkens to `line-strong` for the focused block's ancestors.
- Focus: the caret only — no box. Block selection: `selected` background with 4 px radius spanning the row; multi-selection shows a count chip in the top bar ("4 Bausteine").
- Collapsed: a small chevron before the glyph rotates (120 ms); the hidden child count appears as `ui-caption`.
- Formulated blocks (sent to text) show a thin `lapis` "derived" tick after the content; hover shows "In Text übernommen" with the link "Zum Absatz".

### Paragraph and margin-rail marker

- Prose paragraphs in `write-body`, measure 66 ch, `text-wrap: pretty`, hyphenation by language.
- Rail markers per [design-system.md](design-system.md#signature-element-the-margin-rail). The expansion card is 280 px wide, `vellum-raised`, 8 px radius; it shows one fact per line ("3 frühere Fassungen", then "Zuletzt geändert heute, 14:02") and one action.
- The current sentence (when history or variants exist) gets a 1 px dotted `ink-faint` underline only while the caret is in it.

### Citation and footnote in prose

- Author-date citation: rendered text in `ink`, 1 px dotted `iron` underline at 0.2 em offset; hover or focus shows the peek card; Enter or click opens the citation editor (picker prefilled).
- Footnote marker: superscript numeral in `lapis` (`font-variant-position: super` where available), 24 × 24 px hit area; activating opens the footnote popover (360 px, writing font 15 px, editable in place).
- Note styles: citations become footnotes automatically; the marker looks the same.

### Peek card

- For citations, cross-references, `[[links]]`, terms and footnotes: hover delay 400 ms (pointer), long press (touch), or Space on a focused reference.
- 320–400 px wide, max 280 px tall, `vellum-raised`, 8 px radius, popover shadow; content in the writing font at 15 px; footer actions "Open" (Mod+Enter) and "Open beside" (Mod+Shift+Enter → split).
- Closes on pointer leave after 200 ms, on Esc, or when the caret moves.

### Selection toolbar

- Appears 8 px above a non-empty text selection after the pointer is released (desktop) or above the native selection handles (touch); never while typing with Shift+arrows until 600 ms idle.
- One row of 32 px icon buttons with tooltips: Bold, Italic, Link, Cite (`@`), Footnote, Comment, Turn into sketch block / send to text, Copy for AI, More. `vellum-raised`, 8 px radius.
- Keyboard: Alt+F10 focuses it (WAI-ARIA toolbar pattern), arrows move, Esc returns to the text.

### Slash menu and pickers

- Anchored at the caret, 320 px wide, max 8 visible rows of 36 / 44 px: glyph, name (`ui-body`), one-line description (`ui-small` `ink-muted`), shortcut keycap right-aligned.
- Filtering highlights matched characters with `orpiment-tint` (text stays `ink`); no matches → the line "Nothing found" and the action "Create note “…”".
- Pickers (`@`, `[[`) share the layout; the `@` picker shows author, year and short title on two lines and a locator row after selection.

## Overlays

### Command palette

- 640 px wide (phones: full-width sheet), 15 vh from the top, `vellum-raised`, 12 px radius, dialog shadow, `scrim` behind.
- Input 52 px, `ui-title`, placeholder "Search or run a command"; prefixes `>` commands, `#` sections, `@` sources, `?` help are shown as quiet hints under the input when it is empty.
- Results in groups with sentence-case group labels (`ui-small` `ink-muted`); rows 40 / 48 px: glyph, label, context (`ink-muted`), shortcut keycaps. At most 8 results per group, "Show all" below.
- Keycaps: `ui-caption`, 20 px tall, `line` border, 4 px radius, `vellum` background — never monospace.

### Dialog and sheet

- `Dialog` in `packages/ui`: the button that opens it, a title, the content, a way out (`dismiss`: “Cancel”, or “Close” where there is only something to read) and at most one `action`, which stands last and is primary. 480 / 640 / 880 px wide (small, medium, large), 16 px from the edges of the window at least and clear of what a phone on its side cuts out of it, 12 px radius, padding 24 px, title `ui-title`, buttons right-aligned.
- Below 600 px the same dialog is a sheet from the bottom: 16 px top radius, padding 16 px, grab handle 36 × 4 px in `line-strong` (only where a finger or a pen can use it), buttons as wide as their line, as high as its content but at most 92 % of the window. Which of the two it is follows the window, so a phone that is turned keeps what was typed.
- The title and the buttons stay in view and the content scrolls between them, with a hairline at both ends while there is more than fits; the keyboard reaches it then and scrolls it. Where less than 8 rem would be left for the content (a field with its label and a line of help), everything scrolls together.
- Esc, a press beside it and, on the sheet, a swipe down close it: by a third of its height or with a flick. The swipe begins anywhere but on a control and on what scrolls. Where two fingers have enlarged the page, one finger moves the part of it that shows, and there is no swipe.
- **Where something typed or chosen would be lost** (`keepsInput`), only the way out and the action close it. Esc and a press beside it then move the focus to the way out, so that Enter goes it; the handle is gone. The browser's own back and forward still change the view and close it ([accessibility.md](accessibility.md#keyboard)): what must outlive that belongs into the document, not into a dialog. What was typed is gone with it; `onOpen` is the place to begin afresh.
- Enter in a field does the action, except one that nothing can undo (`kind: 'irreversible'`). A dialog about such an action has the role `alertdialog` and is read with its content, any other by its title.
- It opens in 240 ms — the layer fades in, the sheet slides up as well — and is gone at once, so that the focus is back on its button when the next key is pressed; only a swipe carries the sheet out first. When the button is gone with what the dialog did, whoever did it says where the focus goes.
- **What came of it** is said by a toast or by the view that follows, never by a live region of the page behind: that page is inert until the dialog is gone, and what changes there before stays unread.
- A list opened inside lies above the dialog, and Esc closes the list alone.
- What has the focus when it opens is the dialog as a whole, without a ring, because it is plain to see that it came. When F6 leads back to it from a toast, it has the ring, inside its edge.
- Only for export, change review, settings, irreversible confirmations and onboarding choices. Some of them are opened by a shortcut or from a menu, whose entry is gone by then: how `Dialog` is opened without a button of its own comes with the first one that needs it (M01-14 or M06-12), together with where the focus returns.
- React Aria has a sheet of its own, which moves by scrolling. It is not used (checked with 1.23.0 on 2026-12-28): now and then it stays below the window while the page is already locked, once in some 400 tries with WebKit; [react-spectrum#11015](https://github.com/adobe/react-spectrum/issues/11015) reports the same. The bottom sheet of the [inspector](#inspector) checks it again.

### Select

- `Select` in `packages/ui`: a quiet button that holds label, value and a chevron ("Language: Deutsch") where the choice stands beside other actions. `SelectField`: in a form, a field with the measures of "Inputs", label above and help below, the chevron at its end; hover and press tint it like a secondary button. Its list is a popover (below) with a tick and `selected` on the current entry, never colour alone; the list opens on the current entry.
- **Its name for screen readers stands inside the popover** as hidden text: the open list makes the rest of the page inert, and Chromium takes no name from there (M00-08a). Playwright and axe do not notice, so the test reads the browser's own accessibility tree. The same holds for a menu.
- A choice that needs loading: the focus is back on the button before the value changes, so a `status` says the new value; a failure is an `alert` at the top of the page, linked with `aria-describedby` and followed by the button that helps ("Reload the page"). It does not stand in the bar, which would grow over the page.
- On the closed quiet button, letters and arrows choose nothing: the focus is back there after a choice, and the next letter belongs to the text. In a form they do, as in the forms of the systems. A select always has a value; an error state comes with the first form that needs one.
- The button keeps `pressed` as its background while the list is open, but moves down only for the press itself; a field does not move at all.
- Where the room is short, label and value of the quiet button wrap between words; a word breaks only where it is wider than the whole line. In a bar the button therefore takes a line of its own before one of its words would break.

### Popover and menu

- 8 px radius, `vellum-raised`, padding 4 px; items 32 / 44 px with 8 px horizontal padding and `hover` / `selected` states; hover and press lie over `selected`, so the current entry answers as well. Separators 1 px `line` with 4 px space.
- 4 px below its control, at least as wide as it, at most as wide as the window without 8 px on either side, the margin of the last control in the bar of a phone; a long entry wraps.
- It fades in (180 ms) and is gone at once: the focus is back on its control when the next key is pressed. It goes back in the same moment (`focusBack`), not a frame later as React Aria does it: a dialog looks half a second after it opened where the focus is, and takes one that is nowhere to itself.
- `Menu` in `packages/ui`: a button and its actions in groups, a separator between two groups. Menus show shortcuts right-aligned in `ink-muted`, on a line of their own where label and keys do not fit side by side; the keys belong to the name of the entry ("Delete Del"), as in the menus of the systems, and stay in order from right to left. A device with touch alone (no `any-pointer: fine`) does not show them. Destructive items stand in `rubric` at the end, separated: the component puts them there.
- The arrow keys pass disabled entries and go round in a menu, while the list of a select ends; letters find an entry, Tab stays inside, Esc closes and the focus returns to the control. An open list closes when the view goes ([accessibility.md](accessibility.md#keyboard)): `LeaveProvider` around the app tells every list.

### Toast

- Bottom centre (desktop) or above the bottom navigation (phone), 16 px from what is below it; 40 / 48 px, at most 480 px wide (30 rem, so more with larger text), lines of equal length; `ink` background with `vellum` text in light mode and the inverse in dark; 8 px radius; one message of one or two short sentences plus at most one action ("Undo"). It stays in the part of the window that shows: above an on-screen keyboard, and inside what two fingers have enlarged. Where it would lie on the buttons of an open dialog, it stands above them (`KEPT_FREE`). While it is there, the page scrolls whatever gets the focus to above it.
- Visible 8 s, and for as long as the pointer or the focus is on it; then its 8 s begin anew. At most one at a time: a new toast replaces the old one, but waits while that one is in use, because a press meant for "Undo" must not hit something else; of several that wait, the latest comes. Reachable with F6. Its time runs out, so the action is never the only way to do something: "Undo" is also Mod+Z and ↶ in the accessory bar, and what has failed also shows where it happened.
- `showToast` in `packages/ui` shows one from anywhere, also from a dialog that closes; `Toasts` is its place in the frame of the app. It takes no focus of its own. F6 leads to its action, or to the message where there is none; the action and Escape give the focus back to where it was. Whoever removes what has the focus gives it to a neighbour before the toast comes; if the focus is nowhere all the same, F6 goes to the toast first. A press leaves the focus where it is, so that the keyboard of a phone stays on the screen.
- **It goes sooner** by a swipe down with a finger or a pen, like a sheet, by a click of a mouse on the message, and by Escape while it has the focus. A dialog, list or menu that opens takes it away: what it offers belongs to the page behind, and it would cover the buttons of a sheet or the end of a list. What fails in an open dialog is therefore said in the dialog, above its buttons (`alert`), and not by a toast.
- **A screen reader hears it politely**: its place is a `status` that is there all the time and never changes, with a region with a name ("Notifications") inside while there is a toast (around the `status` it would silence Firefox), and never inert, so that a toast that comes while a dialog or a list is open can be heard and used as well. The action is described by the message.
- The action lies on `filled-hover`, the colour of its label over `ink`, or a finger would take it for more of the message; hover and press use `filled-pressed`. Its focus ring is `vellum`, and so is the one inside the toast when the message has the focus, because `lapis` hardly shows there. In forced colours the toast keeps its system colours, as a filled button does ([buttons](#buttons)), with an edge around the action.
- React Aria has a toast of its own, still marked as unstable. It is not used (checked with 1.23.0 on 2026-12-28): it interrupts a screen reader (`alert` in an `alertdialog`), and its F6 leads neither from an open dialog to the toast nor back.

### Tooltip

- Only for icon buttons, keycaps and truncated text; 400 ms delay, 0 ms when moving between neighbours and with keyboard focus; `ink` background, `vellum` text, `ui-small`, 4 px radius, at most 280 px wide, in forced colours with its system colours kept like a filled button's; never contains interactive content.
- Escape closes it, and so do a press of its control, scrolling, and the pointer leaving the control and the bubble, even while the control keeps the focus. Other keys do not (Ctrl begins a zoom), nor does the scroll that brings a focused button into view. A finger never opens one, and it is hidden from screen readers, so its words are always the name of the control too. A disabled icon button shows none: React Aria's trigger needs a control that takes the focus.

## Controls

### Buttons

| Kind | Look | Use |
|---|---|---|
| Primary | `lapis` background, `on-lapis` text | The one main action of a dialog or view |
| Secondary | `vellum` background, `line-strong` border, `ink` text | Further actions |
| Quiet | No background; `ink-muted` text, `hover` on hover | Toolbar and inline actions |
| Danger | `rubric` text on secondary look | Delete, discard |
| Irreversible | `rubric` background, `on-lapis` text | Only the last step of a confirmation that nothing can undo |

- Two sizes (`Button` in `packages/ui`): 36 px with 16 px padding and `ui-body` 500; compact 32 px with 12 px and `ui-small` 500, for bars and beside other actions. For a finger both are at least 44 px high and wide. 6 px radius. A long label wraps, with its icon beside the first line, and a word wider than the window breaks.
- Hover and press lay `hover` and `pressed` over the background, on the filled kinds `filled-hover` and `filled-pressed`, the colour of the label. A press also moves the button 1 px down (90 ms), not for as long as a list hangs below it. Disabled: `ink-faint` text and a `line` border, the filled kinds too: a grey fill would say pressed.
- Loading (only for network actions): the label stays and a 12 px progress ring replaces the leading icon, so only a button with an icon can load and its width does not change. The button keeps the focus and takes no press; its name begins with what it waits for, and a screen reader says so when the waiting starts under the focus. The end brings back the label alone, so the caller reports the result in a `status` or an `alert`.
- **Icon buttons** (`IconButton`): 28 / 44 px with a 20 / 22 px icon in `ink-muted`, `hover` and `pressed` as background; always with a name, which the tooltip repeats. One that switches something on and off keeps its name and says its state (`aria-pressed`); on, it has a `hover` background, an `ink` icon and a 1 px `line-strong` edge, because the tint alone is far below the 3:1 that a state needs; under the pointer its background is `pressed`, for a press with `hover` on top. An icon that points to a side is mirrored from right to left (`isDirectional`, [i18n.md](../tech/i18n.md#right-to-left)).
- An action that leads to another address is a link with the look of a primary button (`ButtonLink`, 36 / 44 px), so that it opens in a new tab like any link.
- In forced colours the overlays would cover the text, and the browser would draw a plate behind it in the text's own colour: a filled button keeps its system colours there (`forced-color-adjust: none`), and a line under the text shows hover and press. Quiet and icon buttons get an edge there; that of an icon button is thicker under the pointer, and one that is on has the colours of the page the other way round, `CanvasText` with `Canvas`, and an edge in `Highlight` under the pointer: `Highlight` as a fill with `HighlightText` is no more than 2.9:1 in Firefox and 3.8:1 in WebKit (measured 2026-12-27 in Playwright's browsers).

### Inputs

- `TextField` in `packages/ui`, one line, as wide as its place: height 36 / 44 px, `vellum` background, 1 px `line-strong` border, 4 px radius, 12 px padding; label above in `ui-small` 500, always visible; help text below in `ui-small` `ink-muted`; below that the error in `rubric` with an icon. Help and error are linked via `aria-describedby`, in this order.
- What is typed is `ui-body`, for a finger 17 px (`ui-title`, weight 400), because an iPhone zooms into a field whose text is smaller than 16 px. An example in the empty field is `ink-muted`, in forced colours, which do not tell it from what is typed, also italic, and never the only hint. A text that is cut off ends in an ellipsis.
- Focus: border `lapis` plus the 2 px focus ring. With an error the border is `rubric`, also under the focus. Disabled: `ink-faint` text and a `line` border.
- Codes — a DOI, an address, a key — read from left to right in every language (`isCode`), and no keyboard corrects them.
- An error says what is wrong and what to do; it appears when the field loses the focus or the form is sent, not while someone types, goes as soon as the text is right, and leaves the text alone. If a press took the focus, the error waits for the click of that press: it moves what stands below, and the click would miss its button. A screen reader reads it out when it appears; a form that is sent with errors moves the focus to the first field that has one. The messages are the app's own: the browser's come in the language of the browser, so the field has none of the types that the browser checks (`email`, `url`), only their keyboards (`inputMode`).

### Chips

- 24 / 32 px, `ui-small`, 4 px radius; neutral chips use `line` border; kind chips (pro, contra, evidence…) use the pigment wash with pigment text and the type glyph — never colour alone.

### Segmented control and tabs

- `SegmentedControl` in `packages/ui`, for a few choices that all stay in sight: a track 32 / 44 px high with the `hover` tint and 8 px radius, segments with 12 px padding (6 px above and below a label of two lines), `ui-small` 500 in `ink-muted` and, if they have one, a 16 px glyph in front. The chosen segment is `ink` on an indicator, 2 px inside the track: `vellum-raised`, 6 px radius and a 1 px `line-strong` edge, because the fill alone is far below the 3:1 that a state needs (1.2:1 in light, 1.05:1 in dark); the edge has at least 3.1:1 against that fill in every theme. It slides to the next choice in 180 ms, behind the labels it passes; with reduced motion it is simply there.
- Hover and press tint the other segments, and a press makes the label `ink`, because `ink-muted` falls below 4.5:1 where the tints of track and press add up; the chosen one does nothing and does not answer. Disabled: `ink-faint` labels and edge. Where the segments do not fit side by side they take another line.
- For a screen reader it is a named group of radio buttons: one stop for Tab, at the chosen segment, and the arrow keys choose, mirrored from right to left.
- In forced colours the track has an outline and the chosen segment the colours of the page the other way round (`CanvasText` with `Canvas`), like an icon button that is on; a line under the label shows hover and press.
- The view switcher has this look, with glyph and label; below 900 px it hides the labels and keeps them as names and in tooltips. It comes with the text view (M02-02), which also decides whether it is a `SegmentedControl` or a row of links: arrow keys choose at once, and a new view takes the focus ([accessibility.md](accessibility.md)), so every step on the way would open a view.
- Tabs: underline style, 2 px `lapis` indicator, labels `ui-body` 500; overflow scrolls horizontally with fade edges.

### Switches and checkboxes

- Switch 32 × 20 px (touch hit area 44), track `line-strong` → `lapis` when on, thumb `vellum`; label left, state readable as text ("An"/"Aus") for screen readers.
- Checkboxes 16 px with 4 px radius; the todo checkbox in the sketch is the block glyph itself.

## Feature components

### Dispute editor

- Header: title, question (writing font), context; the **decision line** directly below, separated by a `line` rule and without a background: "Entscheidung nötig" with a `rubric` glyph (or "Keine Entscheidung nötig" with a `verdigris` glyph) and the one-sentence explanation.
- Positions as columns on wide screens (≥ 1100 px: up to three side by side), as stacked sections below; each position: name, thesis, proponents (citations), result in the case (emphasised line), arguments as rows with stance glyph (pro/contra), kind chip (Wortlaut, Systematik …), strength as three small dots, rebuttal links.
- Own view at the end, visually connected to the chosen position (2 px `lapis` rule on its left).
- Actions: "Add argument" quiet buttons per position; "Write as prose" (primary) at the end.

### Derivation editor

- Steps as a numbered list: number (tabular), expression (rendered math, click to edit source), justification (`ui-body`), references as small chips ("aus (2), A1").
- Assumptions above, as a short list with their own labels (A1, A2 …); the result emphasised below with a 2 px `ink` rule above it.

### Change review (AI and external edits)

- Dialog (large) or full-screen sheet on phones. Left: list of proposed changes grouped by section with counts and filters (all, clean, conflicts); right: the selected change in context.
- Diff: insertions with `verdigris-wash` background and a `verdigris` underline; deletions with `rubric-wash` background and strikethrough; both announced as "inserted"/"deleted" for screen readers.
- Each change: Accept (A), Edit (E), Reject (R) as buttons with keycaps; "Accept all clean" in the footer; the summary line "7 Änderungsvorschläge. Noch nichts übernommen." stays visible.

### History timeline and diff

- Vertical timeline in the inspector: one row per version with relative time, origin glyph (typed, pasted, AI, restored), and a two-line preview; the current version on top with a `lapis` dot.
- Selecting a version shows a word-level diff against the current one; actions "Restore" (primary) and "Copy".

### Lock screen

- Centred column 360 px on `gesso`: lock glyph (32 px, `ink-muted`), "Gesperrt" (`ui-title`), project title only if allowed, passphrase field (44 px, reveal toggle), primary "Entsperren", quiet links "Mit Passkey" and "Wiederherstellungsschlüssel verwenden".
- Unlock progress: the button label becomes "Entsperren …" with the ring; the field stays editable; wrong passphrase: calm `rubric` text below the field, field keeps its content.

### Find and replace bar

- Docks below the top bar of the current pane: Mod+F opens it; the replace row opens with its toggle, on Windows and Linux also with Ctrl+H (Cmd+H is reserved by macOS); 44 px; fields for find and replace, toggles (case, whole word, regular expression, scope: section / project), counter "3 von 12", previous/next, Replace, Replace all.
- Matches highlighted with `orpiment-tint`, the current one with an additional 2 px `orpiment` outline; "Replace all" is one undo step and shows the toast "12 ersetzt" with the action "Rückgängig".

### Appearance panel ("Aa")

- Popover (desktop) or sheet (phone) with live preview: theme (Auto, Light, Dark, Reading room, High contrast), text size slider (14–28 px with steps), line spacing, line length, writing font, density (comfortable, compact), "Reduce motion" (follows the system by default).
- Stored per device; "Reset" per group.

### Empty state

- Centred in the pane at 40 % height: one sentence in `ui-title`, one sentence of explanation in `ink-muted`, one primary or quiet action. No illustration.
- `EmptyState` in `packages/ui`: two parts of the free height stand above the block and three below, the block is at most 440 px wide, and the sentence is the heading of the view, or of a lower level where the empty state fills only a part of it. The first two are the addresses that lead nowhere: a project that is not on this device, and an address the app does not know (M00-05d).

### Keyboard accessory bar

- Above the on-screen keyboard, 44 px, horizontally scrollable icon buttons (44 × 44): sketch — indent, outdent, `/`, `@`, undo, redo, move up, move down, hide keyboard; text — bold, italic, footnote, `@`, formula, undo, redo, hide keyboard.

### Drag and drop

- Lifted item: `vellum-raised`, popover shadow, 2 % scale, 90 % opacity, follows the pointer; the origin leaves a `lapis-wash` placeholder of the same height.
- Insertion indicator: 2 px `lapis` line with a 6 px circle at its start, indented to the target level; auto-scroll near edges.
- Universal drop: files dropped anywhere show one full-window target ("PDF als Quelle hinzufügen", "Bild als Abbildung einfügen", "Projekt öffnen") depending on the file type.

## Gallery and visual regression

- `/dev/gallery` renders the components in every state (since M00-06); the theme follows the system until one is chosen at the top of the gallery, the reading room among them, as does a text size of 100, 150 or 200 %; the direction follows the language of the interface. It is part of development builds, the previews and the beta, so that it can be looked at on a phone and a tablet, and never of a public build ([platforms-release.md](../tech/platforms-release.md#test-aids)). Its own words are in English; the samples follow the pseudo-locales.
- Hover, focus and press are held there by the attributes React Aria sets, and end-to-end tests compare each with a real pointer and keyboard (`e2e/gallery.spec.ts`, `e2e/gallery-inputs.spec.ts`, `e2e/gallery-lists.spec.ts`, `e2e/gallery-toasts.spec.ts`).
- Playwright captures each component at 1× for visual regression in CI: light in every engine on phone, tablet and desktop; dark, both halves of high contrast, forced colours, the reading room and both pseudo-locales on the desktop of every engine, because the size of the window changes neither a colour nor a language; text at 200 % on the phones, where it has the least room. Of the open lists, menus and dialogs it captures one of each kind in the light, and of the dialogs the form in the other themes, from right to left and with large text. Forced colours are captured in a window as high as the page: after a picture of a page longer than the window, Chromium's emulation draws the plates behind the text, and some colours, no longer as it does for people.
- Reference screens in [reference/](reference/index.html) render the main screens with the real tokens; the implemented screens are compared with them in `/ux-review`.
