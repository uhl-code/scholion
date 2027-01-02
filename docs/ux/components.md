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
- **On phones** the bar holds, in this order: the button that opens the outline, the project title, the save indicator and the search, which opens the command palette. The title is no button there, and there is neither "Aa" nor "⋯": everything that is not writing stands under More in the bottom navigation. "Update app" takes a line of its own below the bar, as on the first-run page, until it is pressed. A view that is left by going back, such as the trash, has the back button and its name instead.

### Project menu

- The project title opens it, in the bar and at the top of the sidebar (on phones at the top of the outline). On desktop and tablet it is the way to all that More holds on phones.
- Rename, save as a file, protect with a passphrase (in a protected project: "Lock" and "Passphrase and key…", which leads to a new passphrase, a new recovery key and taking the protection away); a line; the last two other projects and "All projects"; a line; settings. What else can be done with a whole project (duplicate, archive, delete) stands in the [project list](#project-list), where one sees what happens to it.

- Focus mode hides the top bar; moving the pointer to the top edge or pressing Esc reveals it.

### Sidebar (outline)

- Width 264 px, resizable (220–360), collapsible (Mod+Alt+B).
- **On tablets and phones it lies over the page**, with a `scrim`, 320 px wide or as wide as the window without 56 px, and the button at the start of the bar opens it. It has the edge `raised-border`, as every layer. A press on a section goes there and closes it, as do Esc and a press beside it. Titles take a second line there, because a finger gets no tooltip. On phones it is no bottom sheet: a section is moved up and down with the finger, which would fight with the swipe that closes a sheet.
- The `+` beside "Outline" adds a section after the current one. At the end stand inbox, parking lot and trash with their counts, each only while it holds something.
- **Menu of a section** (right click, the menu key, a long press): rename, add a subsection, move up, move down, delete. Who goes on dragging after the long press moves the section; the menu does the same without dragging ([accessibility.md](accessibility.md)).
- From top to bottom: project row, outline tree, objects (disputes, derivations, boards), notes shortcut, inbox, parking lot and trash.
- **Tree item**: 30 / 44 px; indentation 16 px per level; number in `ink-muted` tabular figures, title in `ink` `ui-body`; status glyph at the end (○ open, ◐ drafted, ● done; each with a text label for screen readers); word count on hover as `ui-caption`.
- Current section: `selected` background, 4 px radius, number and title in `ink`. Drop target while dragging: `lapis-wash` and a 2 px `lapis` insertion line.
- Keyboard: arrow keys navigate, Enter opens, F2 renames, Alt+↑/↓ moves, Tab leaves the tree.

### Inspector

- Width 340 px (300–480), on demand (Mod+Alt+I); on tablets a side sheet, on phones a bottom sheet, which stops at 50 % and 92 % of the window, so that the text above it stays in view. It takes nothing away from the page, so it is no `Dialog`.
- Header: context title (e.g. "Satz in A. II. 1.") and close button. Tabs as an underline tab list (at most five, see [principles-and-layout.md](principles-and-layout.md#inspector)).
- Content uses `ui-small` and `ui-body`; sentence versions and diffs use the writing font at 15 px so they read like the text they belong to.

### Bottom navigation (phone)

- Height 56 px plus safe area; five slots: Sketch, Text, **Capture** (centre, `lapis` glyph in a 44 px circle of `lapis-wash`), Sources, More.
- **Until the text view exists (M02) there are three:** Sketch, Capture, More. Text joins with M02 after Sketch and Sources with M03 after Capture; with four slots Capture stands third, with three and five in the centre. No slot stands there for something that does not exist yet.
- **More** opens a sheet with what is not writing: inbox, parking lot and trash with their counts (each only while it holds something), appearance, data safety with its state in words ("Everything saved"), protect with a passphrase (in a protected project "Lock" and "Passphrase and key…"), then, after a line, all projects and settings. It is a menu in the form of a sheet, with the close button of a sheet. Later views (notes, objects, checks, history) join it.
- Capture opens a one-line sheet that saves to the parking lot; the sheet's field is focused, Enter saves, the sheet stays open for the next thought until swiped down.
- Hidden while the on-screen keyboard is open; the keyboard accessory bar takes its place.

### Save indicator

- A 16 px glyph with a hidden live label; states: saved (quiet dot in `ink-faint`), saving (dot pulses once, 240 ms), offline but saved (dot with a small slash), problem (`rubric` dot plus a short text button "Fix").
- A press opens the [data-safety panel](#data-safety-panel).
- Occupies a fixed slot of 24 px (touch: 44 px), so state changes never move neighbours. Only a problem takes more room, because its word has to be read; the title before it gives way.
- **At risk** (Safari tab, private window, storage almost full) the dot has a ring in `orpiment` and the hidden label says so. What to do stands in the panel, and once in the page (see there).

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
- The first eight: question, claim, pro, contra, evidence, definition, todo, section; a discipline pack may change them. Below a line, "More…" names what else there is. The keycap shows the typed marker (`[?]`) that does the same; a device with touch alone does not show it.
- On phones it ends above the keyboard accessory bar and scrolls. It is as high as lets the last row show by half, so that one sees that it goes on.
- Pickers (`@`, `[[`) share the layout; the `@` picker shows author, year and short title on two lines and a locator row after selection.

## Overlays

### Command palette

- 640 px wide (phones: full-width sheet), 15 vh from the top, `vellum-raised`, 12 px radius, dialog shadow, `scrim` behind.
- Input 52 px, `ui-title`, placeholder "Search or run a command"; prefixes `>` commands, `#` sections, `@` sources, `?` help are shown as quiet hints under the input when it is empty.
- Results in groups with sentence-case group labels (`ui-small` `ink-muted`); rows 40 / 48 px: glyph, label, context (`ink-muted`), shortcut keycaps. At most 8 results per group, "Show all" below.
- Keycaps: `ui-caption`, 20 px tall, `line` border, 4 px radius, `vellum` background — never monospace.

### Dialog and sheet

- `Dialog` in `packages/ui`: the button that opens it, a title, the content, a way out (`dismiss`: “Cancel”, or “Close” where there is only something to read) and at most one `action`, which stands last and is primary. 480 / 640 / 880 px wide (small, medium, large), 16 px from the edges of the window at least and clear of what a phone on its side cuts out of it, 12 px radius, padding 24 px, title `ui-title`, buttons right-aligned.
- Below 600 px the same dialog is a sheet from the bottom: 16 px top radius, padding 16 px, grab handle 36 × 4 px in `line-strong` (only where a finger or a pen can use it), edge `raised-border` as on every layer, buttons as wide as their line, as high as its content but at most 92 % of the window. Which of the two it is follows the window, so a phone that is turned keeps what was typed.
- The title and the buttons stay in view and the content scrolls between them, with a hairline at both ends while there is more than fits; the keyboard reaches it then and scrolls it. Where less than 8 rem would be left for the content (a field with its label and a line of help), everything scrolls together.
- Esc, a press beside it and, on the sheet, a swipe down close it: by a third of its height or with a flick. The swipe begins anywhere but on a control and on what scrolls. Where two fingers have enlarged the page, one finger moves the part of it that shows, and there is no swipe.
- **Where something typed or chosen would be lost** (`keepsInput`), only the way out and the action close it. Esc and a press beside it then move the focus to the way out, so that Enter goes it; the handle is gone. The browser's own back and forward still change the view and close it ([accessibility.md](accessibility.md#keyboard)): what must outlive that belongs into the document, not into a dialog. What was typed is gone with it; `onOpen` is the place to begin afresh.
- Enter in a field does the action, except one that nothing can undo (`kind: 'irreversible'`). A dialog about such an action has the role `alertdialog` and is read with its content, any other by its title.
- It opens in 240 ms — the layer fades in, the sheet slides up as well — and is gone at once, so that the focus is back on its button when the next key is pressed; only a swipe carries the sheet out first. When the button is gone with what the dialog did, whoever did it says where the focus goes.
- **What came of it** is said by a toast or by the view that follows, never by a live region of the page behind: that page is inert until the dialog is gone, and what changes there before stays unread.
- A list opened inside lies above the dialog, and Esc closes the list alone.
- What has the focus when it opens is the dialog as a whole, without a ring, because it is plain to see that it came. When F6 leads back to it from a toast, it has the ring, inside its edge.
- Only for export, change review, settings, protection with a passphrase, irreversible confirmations and onboarding choices. Some of them are opened by a shortcut or from a menu, whose entry is gone by then: how `Dialog` is opened without a button of its own comes with the first one that needs it (M01-14 or M06-12), together with where the focus returns.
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

- Popover (desktop, 376 px) or sheet (phone). The page itself is the preview: no `scrim`, every change at once, and the sheet leaves at least a third of the window free; it scrolls where the room is short. On desktop the column moves clear of the panel, as it does for the inspector, so that the ends of the lines can be seen. It takes nothing away from the page, so it is no `Dialog`.
- In this order: theme, text size (slider, 14–28 px in steps of 1, with its value), writing font, line spacing (tight, normal, wide), line length (narrow, normal, wide), density (comfortable, compact); the values are in [design-system.md](design-system.md#details). Three steps instead of a slider, because nobody looks for 1.7. Where a narrow line does not fit into the window, all three would look the same, and on touch no density may make a target smaller: there the two are not shown.
- **The five themes** have one name and one order everywhere: Automatic, Light, Dark, Reading room, High contrast — in German Automatisch, Hell, Dunkel, Lesesaal, Hoher Kontrast. They are no segmented control, which would take two lines on phones, but tiles of 52 × 44 px in the colours of the theme (`data-theme` on the tile; Automatic shows both halves) with the name below in `ui-caption`; a group of radio buttons for a screen reader. The chosen one has a 2 px `lapis` outline at 2 px distance and its name in `ink` 500. Where five do not fit side by side, they take another line.
- Stored per device, which a line at the end says, beside "Reset". "Reduce motion" stands in the [settings](#settings), because it changes nothing that the preview could show.

### Project list

- The view at the root of the app once there is a project: title "Projects" (`ui-heading`), "New project" as the primary button (on phones at the bottom, as wide as the window), and from eight projects on a field that searches titles; before that one sees them all. Column 880 px.
- A row per project, last opened first: title in `write-h3`, the question in `write-note` `ink-muted`, at the end when it was open last and the deadline if there is one. No cards, no counts of words, no progress. A press opens the project at the last place.
- A project that is locked shows a lock and "Locked project" instead of title and question, unless the setting allows the title ([encryption.md](../tech/encryption.md#unlocking-and-locking-enc-03)).
- The row's menu: rename, duplicate, archive, save as a file, and apart from them "Move to trash".
- **"New project"** opens the empty question line of the first run, and nothing is created before something is typed. From the second project on, a quiet button "Protect with a passphrase" stands below the line and goes through the [three steps](#protect-with-a-passphrase) first; with "Encrypt new projects" on, they come by themselves.
- Below the list stand three quiet buttons: "Open file", which brings in a project saved on another device (M01-17b), and, each only while it holds something, archived projects and the trash. The place that frees space lists the projects with their size.

### "Where was I?"

- A card on `vellum-raised` with the popover's radius and shadow, 320 px wide at the bottom end of the page (phones: between the page margins above the bottom navigation). It lies over the page and moves nothing, does not take the focus, and a screen reader hears it politely.
- It says when one was last here, in which section the caret stood, the start of that block, the last note to self as "Next", and up to three open questions (phones: their number, which opens the list). One primary button, "Continue there", sets the caret; note and questions are links to their blocks. It is a `REGION`, so that F6 leads into it, and a toast stands above it.
- It comes when a project is opened more than an hour after it was last in front and there is something to say (coming back from another app for a moment is no return), and goes with the first letter typed, with Esc while it has the focus, or with its close button.

### Trash

- A view with a title (`ui-heading`), one line that says how long things stay (30 days), and a row for each deleted section: title in `write-h3`, what it holds, when it was deleted, how many days are left (a section without a date, [invariant 6](../tech/data-model.md#invariants-tested-with-property-tests), shows neither), and the button "Restore", which puts it back where it was, or at the end if that place is gone. Restoring shows a toast with "Undo".
- "Empty trash" (danger) asks first, with the number of sections, subsections and blocks that cannot be brought back afterwards; on phones it stands after the rows, below a line and 48 px from the last "Restore". If the history keeps the words of an emptied trash for a while (M01-01c, M01-08d), the line at the top and the question say until when. The trash of the project list looks the same.

### Settings

- A large dialog (880 px; on phones a sheet) with one page of groups that scrolls, a list on the left that leads to them (desktop only) and a search field above that leaves only what matches. Groups in M01: general (language), appearance (opens the [panel](#appearance-panel-aa) after closing the dialog, so that the page can be seen; reduce motion: as the device, on, off), encryption (encrypt new projects, lock after, show titles of locked projects), keyboard, about.
- Each row: name, one line of help if it needs one, the control at the end. Everything works at once, so the only button is "Close". A group has "Reset" only while something in it differs from the default, and language has none: one press would leave a user in a language they cannot read.

### Data-safety panel

- Popover (360 px) at the save indicator, on phones a sheet. First one sentence on the state, with the dot: "Everything saved" and when, or since when it is not.
- Then facts as label and value: place, whether the browser deletes it by itself (`persist()`), space used and available, passphrase or none, and when a file was last saved. The app cannot know where such a file went, and a download usually lies on the same device; so the sentence below says that it helps only somewhere else, and the panel never calls it a copy outside the device. Then the button "Save as a file".
- **A risk** (Safari tab, private window, storage almost full) stands between state and facts on `gesso` with a `line` border (in high contrast `gesso` is the colour of the panel), with the one step that helps: in a Safari tab "Move my project". The same notice comes once in the page by itself, at the end of the sketch, after 10 blocks or 2 minutes of work ([onboarding-and-help.md](onboarding-and-help.md)); who closes it finds it here.
- **A problem** replaces the first sentence, says what it means for what was typed, and its first button is the primary one. The second for a full storage, "Free up space", shows all projects with their size; the trash of one project alone frees little, because snapshots hold its words for a while. The dot is never the only sign: the indicator says "Fix" beside it.

### Protect with a passphrase

- A dialog of medium size in three steps, which its head counts ("Step 1 of 3"); `keepsInput`, so there is no handle on phones. Nothing is encrypted before the last step, and "Cancel" leaves everything as it was. After it the dialog says that the files are being rewritten, until that is done; then a toast says "Project protected".
- **Step 1, passphrase:** what it means if both secrets are lost, before anything is typed. The field shows what is typed, so that nobody locks themselves out with a slip, and hides it at the press of the eye. Below it a bar in four parts and a word about the strength; "Suggest words" fills in six, in the order they were drawn, which fill the bar. For a project that exists already it says that files saved before stay readable, that the device may keep traces of the old text, and that confidential work is best protected when it is created ([encryption.md](../tech/encryption.md#turning-encryption-on-enc-01-enc-02)).
- **Step 2, recovery key:** 14 groups of four in the interface typeface with tabular figures, whose 0 and O, 1 and I differ (seven in a line, on phones four), always from left to right, on `gesso` with a `line` border. Above the three ways to keep it — copy, print with a QR code, save as a file — stands where it belongs: on paper or in a password manager, not on this device alone.
- **Step 3, check:** the last group typed back, with the key covered, because copying it from the screen would prove nothing. "Show the key again" goes back.

### A window that only reads

- While another window writes ([one window writes](../tech/storage-sync.md#one-window-writes)), the page looks the same but has no caret, handles or `+`. The bar says "Read only" in the place of the save indicator, at the very end.
- A note on `vellum-raised` at the bottom of the page, where toasts are (a toast stands above it), marked as a `REGION`: "Only reading here", that another window writes, and the button "Write here". It comes after 1 s, so that a change of tabs does not show it.
- If the other window does not answer, the note says so and what helps: go there for a moment; after that one can write here. Never a button that takes the lock by force. Only when that did not help either does it offer to close the other window, with a warning that its last words may be lost.
- **If the other window cannot save,** the note says that instead, and that its words exist only there: save as a file or free up space there first.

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
