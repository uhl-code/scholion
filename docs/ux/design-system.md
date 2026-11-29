# Design system

Foundations: direction, colour, type, space, motion, icons, voice, craft. Component specifications: [components.md](components.md). Visual target: [reference screens](reference/index.html) — every implemented screen is compared against them.

## Direction: the quiet manuscript

**Subject.** Scholarship: questions, sources, arguments, drafts. A *scholion* is the note a scholar wrote into the margin of a manuscript.
**Audience.** Students and researchers in long, concentrated sessions on laptops, tablets and phones, many of them reading for hours.
**Primary job.** Think and write with nothing in the way — and feel looked after while doing it.

The screen is a page. Colour is rare and meaningful: it comes from the pigments of historical manuscripts and marks *kinds* of content, the way rubrication once marked structure. Everything else is ink on a cool, neutral ground. The interface recedes while one writes and is precise and generous when one reaches for it.

**One memorable element:** the **margin rail** — a quiet column beside the text that holds the scholia of the digital age: versions, sources, comments and the origin of each paragraph. Everything around it stays disciplined.

### Checked against generic defaults

| Generic default | Decision here |
|---|---|
| Warm cream background with terracotta/clay accent | Cool neutral "gesso" ground, iron-gall blue-black ink, lapis-blue accent |
| Near-black with one acid accent | Dark mode is a blue-graphite "night reading room", not tinted black |
| Broadsheet hairlines everywhere | Separation by space and tone; rules only where they encode structure (tables, section ends) |
| SaaS card grid | No cards in the writing area; cards exist only on the canvas, where they are the actual object |
| All-caps eyebrow labels, middle-dot meta strings, monospace data labels, arrows appended to links | Not used. Sentence-case labels; metadata as separate chips or plain text |
| Inter or system UI font by default | Atkinson Hyperlegible Next (designed for legibility), Source Serif 4 for writing |
| Purple sparkles for AI | AI origin is a neutral outline marker in the margin; no special colour |
| Coloured pills for citations inside prose | Citations look like typeset citations; editing affordances appear on hover and focus |

### Design principles

1. **Content is the brightest thing on screen.** Chrome uses `ink-muted` and small sizes; the user's words use `ink` and the writing font.
2. **Quiet until asked, precise when asked.** Controls appear on intent; when they appear they are generous: large targets, clear labels, shortcuts shown.
3. **Rhythm over decoration.** Hierarchy comes from size, weight, space and alignment — not from boxes, lines or colour.
4. **Every pixel aligned.** One 4 px grid, one baseline per row, optical alignment of icons with text.
5. **Instant and steady.** Local actions respond within one frame; nothing jumps, flickers or reflows after it appeared.
6. **Comfort is adjustable.** Text size, line length, spacing, theme and density are one tap away and remembered per device.

## Colour

### Pigment palette

| Token | Role | Light | Dark |
|---|---|---|---|
| `gesso` | App background | `#F6F7F5` | `#141821` |
| `vellum` | Page/editor surface | `#FFFFFF` | `#1A1F2A` |
| `vellum-raised` | Popovers, menus, sheets | `#FFFFFF` | `#222836` |
| `ink` | Primary text | `#1D2330` | `#E6E4DF` |
| `ink-muted` | Secondary text, numbers, placeholders | `#5A6272` | `#A3AAB7` |
| `ink-faint` | Thread lines, disabled glyphs (never text that must be read) | `#A7ADB8` | `#4E5768` |
| `line` | Decorative separators | `#DDE0E4` | `#2C3342` |
| `line-strong` | Boundaries of inputs and controls (≥ 3:1) | `#878E9B` | `#646E82` |
| `lapis` | Accent: links, focus ring, primary actions, embeds | `#2A4DA8` | `#8EA6F5` |
| `on-lapis` | Text on `lapis` buttons | `#FFFFFF` | `#0F1422` |
| `verdigris` | Pro arguments, insertions, success | `#2B7A68` | `#6CC2AC` |
| `rubric` | Contra arguments, deletions, destructive actions, check findings | `#A7372C` | `#EE8A7C` |
| `orpiment` | Questions | `#8A6512` | `#E2B85C` |
| `orpiment-tint` | Highlights, search hits | `#F4E3B5` | `#3A3020` |
| `indigo` | Definitions, terms | `#4B3F9E` | `#B1A6FA` |
| `iron` | Evidence, sources | `#3E5C76` | `#8FB1CC` |

### State colours and washes

| Token | Use | Light | Dark |
|---|---|---|---|
| `hover` | Hover surface | `ink` at 5 % (`color-mix`) | `ink` at 6 % |
| `pressed` | Pressed surface | `ink` at 9 % | `ink` at 10 % |
| `selected` | Selected rows and blocks | `#EAEDF6` | `#313A53` |
| `text-selection` | `::selection` | `#D4DBEE` | `#414D6F` |
| `scrim` | Behind dialogs and sheets | `rgba(20,24,33,.32)` | `rgba(0,0,0,.52)` |
| `verdigris-wash` | Insertions, pro chips | `#EAF2F0` | `#27393F` |
| `rubric-wash` | Deletions, findings | `#F6EBEA` | `#3C3037` |
| `lapis-wash` | Drop targets, current item | `#EAEDF6` | `#2D354A` |
| `orpiment-wash` | Open questions filter | `#F3F0E7` | `#3A3732` |
| `indigo-wash` | Term highlights | `#EDECF5` | `#32354B` |
| `iron-wash` | Source chips in the inspector | `#ECEFF1` | `#2D3644` |

### Contrast (computed, WCAG 2.2)

| Pair | Light | Dark |
|---|---|---|
| `ink` on `gesso` / `vellum` | 14.6 / 15.7 | 14.0 / 13.0 |
| `ink-muted` on `gesso` / `vellum` | 5.7 / 6.1 | 7.6 / 7.1 |
| `lapis` on `vellum` | 7.7 | 7.0 |
| `verdigris`, `rubric`, `orpiment`, `indigo`, `iron` on `vellum` | 5.1, 6.5, 5.3, 8.4, 7.0 | 7.8, 6.7, 8.8, 7.6, 7.3 |
| each pigment on its own wash | ≥ 4.5 | ≥ 5.1 |
| `ink` on `selected` / `text-selection` | 13.4 / 11.4 | 8.9 / 6.6 |
| `on-lapis` on `lapis` | 7.7 | 7.8 |
| `line-strong` on `vellum` / `gesso` | 3.3 / 3.1 | 3.2 / 3.5 |

Rules:

- Text uses only `ink`, `ink-muted`, `lapis`, `on-lapis` and the pigments. Inside `orpiment-tint` highlights text is always `ink` (green and ochre text drop below 4.5:1 there).
- Pigments mark small things — glyphs, chips, thin accents, diff washes — never large areas.
- Inputs and controls draw their boundary with `line-strong`; `line` is decoration only.
- The focus ring is 2 px `lapis` with 2 px offset, following the element's radius.
- `color-scheme: light dark` is set so form controls and scrollbars match; scrollbars are thin (`scrollbar-width: thin`, `scrollbar-color: var(--ink-faint) transparent`).
- Images and PDFs keep their colours in dark mode; a setting dims them to 88 % brightness.

### Themes

- **Light** (default) and **Dark** follow the system.
- **High contrast**: `ink` `#000000` on `#FFFFFF` (dark: `#FFFFFF` on `#000000`), 2 px borders, pigments darkened (light) or lightened (dark) to ≥ 7:1.
- **Reading room** (optional, warm, lower blue light): ground `#EFEBE3`, page `#F7F4EE`, ink `#2A2622`. Offered for long reading; not the default.
- `forced-colors: active` maps everything to system colours; the margin rail and block glyphs keep their shapes.

All colours are CSS custom properties (`--color-ink`, …) in `packages/ui/src/tokens.css`, generated from one token file (`packages/ui/tokens.json`) that the reference screens use too. Components never use raw values.

## Typography

### Typefaces

| Role | Typeface | Notes |
|---|---|---|
| Interface | Atkinson Hyperlegible Next | Weights 400, 500, 700; designed for legibility, distinctive letterforms |
| Writing (sketch, text, question line, headings) | Source Serif 4, variable with optical sizes | `font-optical-sizing: auto`; the optical size follows the font size |
| Code and LaTeX source | IBM Plex Mono | Only for code and formula source — never for labels or numbers |
| Mathematics | KaTeX fonts | Inherit size from the surrounding text |

### Scale

| Token | Font | Size / line height | Weight | Use |
|---|---|---|---|---|
| `ui-caption` | Interface | 12 / 16 | 400 | Counts, timestamps, keycaps |
| `ui-small` | Interface | 13 / 18 | 400, 500 | Secondary labels, sidebar meta |
| `ui-body` | Interface | 15 / 22 | 400, 500 | Default interface text, menus, buttons |
| `ui-title` | Interface | 17 / 24 | 500 | Dialog titles, panel headings |
| `ui-heading` | Interface | 20 / 28 | 700 | Settings and help page titles |
| `write-body` | Serif | 18 / 29 desktop, 17 / 27 phone | 400 | Prose |
| `write-sketch` | Serif | 17 / 26 desktop, 17 / 26 phone | 400 | Sketch blocks |
| `write-h1` … `write-h4` | Serif | 26 / 34, 22 / 30, 19 / 28, 18 / 28 | 600 | Section headings by level |
| `write-question` | Serif, display optical size | 32 / 40 desktop, 26 / 34 phone | 500 | The research question — the one large typographic moment |
| `write-note` | Serif | 15 / 22 | 400 | Footnotes, captions, block quotes |

Sizes are defined in `rem` so OS text size and the user's text-size setting scale everything together.

### Details

- **Measure**: prose 60–72 characters (default 66 ch, adjustable 50–90); sketch rows up to 80 ch.
- **Wrapping**: `text-wrap: balance` for headings and the question line; `text-wrap: pretty` for prose where supported. `hyphens: auto` in prose with the block's `lang`, at most two consecutive hyphenated lines (`hyphenate-limit-lines`), never in headings.
- **Numbers**: proportional lining figures in prose; `tabular-nums` in tables, counts, outline numbers, timestamps and the margin rail.
- **Features**: kerning and standard ligatures on; discretionary ligatures off; small caps only where a citation style prescribes them (`font-variant-caps`, never fake small caps).
- **Punctuation**: language-correct quotes and spaces ([../tech/i18n.md](../tech/i18n.md)); `hanging-punctuation: first` for block quotes where supported.
- **Paragraphs**: spacing between paragraphs (0.6 em) by default; "book style" (first-line indent 1.5 em, no spacing) as an option for long texts.
- **Links in prose**: `lapis`, underline 1 px at 0.18 em offset; visited links look the same.
- **Citations in prose**: the rendered citation in `ink` with a 1 px dotted `iron` underline (author-date styles) or a superscript numeral (note styles); never a pill.
- **Caret** `lapis`, 2 px; **selection** `text-selection`.
- **Font loading**: self-hosted, subset per script, `font-display: swap` with metric-matched fallbacks (`size-adjust`, `ascent-override`) so swapping fonts never shifts layout.
- Writing-font options: Source Serif 4 (default), Literata, Atkinson Hyperlegible Next, Noto Serif, system serif. Text size 14–28 px, line height 1.4–2.0, paragraph spacing and letter spacing adjustable.
- Scripts not covered by the shipped fonts (CJK, Arabic, Hebrew, Devanagari, polytonic Greek) use system fonts first; Noto families download on demand when a project's content language needs them, then stay cached offline.
- Sentence case everywhere. No all-caps labels.

## Space, size, shape

### Spacing and grid

- **Base unit 4 px.** Scale: 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96. Component heights and paddings use the scale; text sits on its own line height.
- **Writing column**: centred in the main area; when the inspector opens, the column keeps its position if there is room and otherwise shifts left smoothly (240 ms) — it never jumps.
- **Side widths**: sidebar 264 px (resizable 220–360), inspector 340 px (resizable 300–480), margin rail 44 px, Randnummern column 48 px.
- **Gutters**: 24 px between panes on desktop, 16 px page padding on phones (plus safe areas), 32 px on tablets.
- **Vertical rhythm in the writing area**: section heading — 40 px above, 12 px below; paragraph gap 0.6 em; sketch rows 2 px apart; the brief header ends 32 px above the first section.

### Sizes

| Element | Desktop (pointer) | Touch |
|---|---|---|
| Control height (button, input, select) | 32 (compact), 36 (default) | 44 |
| Top bar | 48 | 52 + safe area |
| Bottom navigation | — | 56 + safe area |
| Sidebar row / tree item | 30 | 44 |
| Sketch row (min) | 34 | 44 |
| Icon | 16 in text rows, 20 in bars | 22 |
| Hit area of icon buttons | ≥ 28 × 28 (visual 24) | ≥ 44 × 44 |

### Shape

- Radius by hierarchy: 0 for the page surface, 4 px chips and inputs, 6 px buttons, 8 px menus, popovers and canvas cards, 12 px dialogs, 16 px top corners of phone sheets.
- Nested radii: inner radius = outer radius − padding (minimum 2 px).
- Elevation only for floating layers. Light: popovers `0 1px 2px rgba(20,24,33,.06), 0 8px 24px rgba(20,24,33,.12)`; dialogs `0 2px 6px rgba(20,24,33,.08), 0 24px 56px rgba(20,24,33,.18)`. Dark: `vellum-raised` plus a 1 px `line` border and a faint shadow `0 12px 32px rgba(0,0,0,.4)`. Static content has no shadow.
- Layers (`z-index`): sticky bars 10, overlay sidebar 20, popovers and menus 30, sheets and dialogs 40, command palette 45, toasts 50, tooltips 60.

### Breakpoints and containers

Layouts switch at 600, 1024 and 1440 px ([principles-and-layout.md](principles-and-layout.md#breakpoints-and-layouts)); inside panes, components use container queries (`@container`) so a split pane behaves like the narrower layout it effectively is.

## Motion

- **Durations**: 90 ms (press feedback), 120 ms (state changes), 180 ms (popovers, menus, segmented control), 240 ms (panels, sheets, column shift), 320 ms (Formulate).
- **Easing**: entering `cubic-bezier(.2,0,0,1)`, leaving `cubic-bezier(.4,0,1,1)`, moving `cubic-bezier(.3,0,.2,1)`. Drag-and-drop settles with a critically damped spring (no overshoot).
- **What moves**: only `transform` and `opacity`; layout never animates. Every animation is interruptible; a new action cancels the old animation from its current state.
- Motion only answers user actions, with two deliberate moments:
  1. **Formulate**: in split view, sent blocks lift from the sketch and settle as paragraphs in the text column (320 ms, 24 ms stagger, at most six blocks animate; more appear together). This is the product's characteristic motion.
  2. **First question**: after Enter, the question line settles into the header (240 ms).
- View switches are instant; only the segmented control's indicator slides (180 ms).
- No entrance animations for lists or sections, no hover transitions on every element, no celebrations, no skeleton shimmer for local data.
- `prefers-reduced-motion`: transforms become 120 ms cross-fades or nothing; the Formulate moment becomes a cross-fade with a brief `lapis-wash` on the new paragraphs.

## Block-type markers

Custom monochrome SVG glyphs on a 16 px grid, drawn as one coherent set (1.5 px stroke, round caps, same optical weight as Atkinson Hyperlegible's stems). Never emoji. Every glyph also has a text name for screen readers and tooltips.

| Type | Glyph | Colour |
|---|---|---|
| Thought | small solid dot | `ink-muted` |
| Question | question mark | `orpiment` |
| Claim | solid diamond | `ink` |
| Pro | plus | `verdigris` |
| Contra | minus | `rubric` |
| Evidence | "supports" mark (⊢) | `iron` |
| Definition | triple bar (≡) | `indigo` |
| Example | circled dot (⊙) | `ink-muted` |
| Quote | opening quotation mark | `ink` |
| Formula | italic x | `ink` |
| Todo | checkbox (checked: tick) | `ink` |
| Note to self | small pen nib | `ink-muted` |
| Embed (dispute, derivation, board) | object glyph of its kind | `lapis` |

## Icons

- **Own glyphs** for the core vocabulary: block types, the five views (sketch, text, canvas, sources, notes), the margin-rail markers (versions, sources, comments, origin, derived-from, finding), lock and the app mark. Same grid and stroke as the block glyphs.
- **Utility icons**: Lucide (ISC licence), drawn with `absoluteStrokeWidth` at 1.5 px so 16, 20 and 22 px icons share one weight.
- Icons align optically to the cap height of adjacent text; icon-only buttons always have a tooltip and an accessible name.

## Signature element: the margin rail

- A 44 px column beside the text column (right in left-to-right scripts, left in right-to-left), aligned with the first baseline of each paragraph.
- Up to three markers per paragraph, by priority: check finding, origin (AI-suggested, imported, pasted), versions (only if more than one), sources, comments, derived-from link. More markers collapse into "+n".
- Markers are 16 px glyphs in `ink-muted` with a 28 px hit area; the paragraph's markers brighten to `ink` while the caret is in it; findings use `rubric`.
- Hover or focus expands a marker into a small card (180 ms); click or Enter opens the inspector tab. Keyboard: Mod+Alt+→ moves focus from the paragraph to its markers, Esc returns.
- On phones the rail collapses into one trailing marker after the paragraph; tapping opens a bottom sheet.
- Randnummern, when enabled, sit in the opposite margin in `ink-muted` tabular figures.

## Imagery, app icon and sound

- No illustrations, stock imagery or mascots. Empty states are typographic.
- **App icon**: a vellum-white page with a single lapis margin mark on a gesso ground; maskable variant with the 80 % safe zone; monochrome variant for Android themed icons and the favicon.
- **Sound**: none. **Haptics** (native shells only): one light tick when a block indents, a drop lands, or a lock engages.

## Voice and microcopy

- Plain verbs, sentence case, no filler, no exclamation marks.
- Name things the way users think about them (see the [glossary](../product/glossary.md)); one word per concept.
- A button says what happens; the confirmation uses the same verb ("Formulate" → "3 blocks formulated").
- Errors state what happened and how to fix it, without apology, in the interface's voice.
- Empty states invite one action.
- German UI uses impersonal phrasing; where direct address is unavoidable it uses "du" (D-07).

| Situation | English | German |
|---|---|---|
| First line placeholder | What question should this work answer? | Welche Frage soll die Arbeit beantworten? |
| Empty section | What should this section establish? | Was soll dieser Abschnitt zeigen? |
| Mod+S | Everything is saved · Name snapshot | Alles ist gespeichert · Fassung benennen |
| Delete toast | Block deleted · Undo | Baustein gelöscht · Rückgängig |
| Network needed | Looking up a DOI needs internet. Your entry is kept. | Für die DOI-Suche ist Internet nötig. Der Eintrag bleibt erhalten. |
| Safari storage | Safari can delete website data after 7 days without use. Add Scholion to the Home Screen to keep projects safe. | Safari kann Website-Daten nach 7 Tagen ohne Nutzung löschen. Scholion zum Home-Bildschirm hinzufügen, damit Projekte sicher bleiben. |
| AI review | 7 proposed changes. Nothing has been applied yet. | 7 Änderungsvorschläge. Noch nichts übernommen. |
| Import error | This BibTeX file can't be read: line 42 has an unclosed brace. | Diese BibTeX-Datei ist nicht lesbar: In Zeile 42 fehlt eine schließende Klammer. |
| Lock screen | Locked · Unlock | Gesperrt · Entsperren |
| Find and replace | 12 matches in 4 sections · Replace all | 12 Treffer in 4 Abschnitten · Alle ersetzen |
| Back after a jump | Back to A. II. 1. | Zurück zu A. II. 1. |

(The "·" in the table separates message and action button; it is not a UI pattern.)

## Craft checklist

Every screen passes these before a UI task is done; `/ux-review` checks them on screenshots.

1. Spacing and component sizes come from the scale; nothing is nudged by odd pixels.
2. Text in one row shares a baseline; icons align to the cap height.
3. One primary action per view, at most one `lapis` button visible.
4. No content shift: not on font load, not when the save indicator changes, not when counts update (reserved space, tabular figures).
5. Long German words, 200 % text size and the `en-XA` pseudo-locale fit without truncating meaning; truncation uses an ellipsis plus the full text in a tooltip.
6. Hover, focus, pressed, selected, disabled and loading states exist and look intentional in light, dark and high contrast.
7. Touch layouts: targets ≥ 44 px, nothing important under the on-screen keyboard, safe areas respected.
8. Scrolling stays at 60 fps; interactions answer within 100 ms (INP).
9. Empty, error and offline states read well and offer the one next step.
10. The screen matches its reference screen in hierarchy, spacing and tone ([reference/index.html](reference/index.html)).

## Do not ship

- Spinners for local operations (local work must feel instant; skeletons only for network results).
- Hover-only affordances without keyboard and touch equivalents.
- Meaning by colour alone.
- Badges, streaks, confetti, celebratory animations, or any pressure mechanics.
- Placeholder text as the only label of an input (the question line has a visually hidden label).
- Modal dialogs for reversible actions.
- Layout that jumps after it appeared, or animations of width, height, top or left.
- More than one accent colour in chrome, gradients as decoration, glassmorphism, drop shadows on static content.
