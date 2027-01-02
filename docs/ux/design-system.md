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
| `vellum-raised` | Popovers, menus, sheets; the chosen segment of a segmented control | `#FFFFFF` | `#222836` |
| `raised-border` | Border of popovers, menus, sheets and dialogs, always drawn so that no theme changes a size | `transparent` | `#2C3342` |
| `bar-border` | Edge of the top bar, where `gesso` and `vellum` are the same colour | `transparent` | `transparent` |
| `ink` | Primary text | `#1D2330` | `#E6E4DF` |
| `ink-muted` | Secondary text, numbers, placeholders | `#5A6272` | `#A3AAB7` |
| `ink-faint` | Thread lines, disabled controls with their labels (never text that must be read) | `#A7ADB8` | `#4E5768` |
| `line` | Decorative separators | `#DDE0E4` | `#2C3342` |
| `line-strong` | Boundaries of inputs and controls (≥ 3:1) | `#878E9B` | `#6A7489` |
| `lapis` | Accent: links, focus ring, primary actions, embeds | `#2A4DA8` | `#8EA6F5` |
| `on-lapis` | Text on `lapis` buttons, and on the `rubric` ones that nothing can undo | `#FFFFFF` | `#0F1422` |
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
| `filled-hover` | Hover on a filled button | `on-lapis` at 8 % | `on-lapis` at 10 % |
| `filled-pressed` | Press on a filled button | `on-lapis` at 14 % | `on-lapis` at 16 % |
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

| Pair | Light | Dark | Reading room | High contrast, light | High contrast, dark |
|---|---|---|---|---|---|
| `ink` on `gesso` / `vellum` | 14.6 / 15.7 | 14.0 / 13.0 | 12.6 / 13.7 | 21.0 / 21.0 | 21.0 / 21.0 |
| `ink-muted` on `gesso` / `vellum` | 5.7 / 6.1 | 7.6 / 7.1 | 5.7 / 6.2 | 10.4 / 10.4 | 14.6 / 14.6 |
| `ink-muted` on `vellum-raised` / `selected` | 6.1 / 5.2 | 6.3 / 4.8 | 6.4 / 5.3 | 10.4 / 7.8 | 14.6 / 9.4 |
| `lapis` on `gesso` / `vellum` | 7.2 / 7.7 | 7.5 / 7.0 | 7.0 / 7.6 | 10.3 / 10.3 | 11.9 / 11.9 |
| `verdigris`, `rubric`, `orpiment`, `indigo`, `iron` on `vellum` | 5.1, 6.5, 5.3, 8.4, 7.0 | 7.8, 6.7, 8.8, 7.6, 7.3 | 5.9, 6.3, 6.0, 7.8, 7.0 | 8.8, 9.2, 9.2, 10.9, 10.0 | 13.7, 11.8, 14.1, 12.7, 13.2 |
| `verdigris`, `rubric`, `orpiment`, `indigo`, `iron` on `gesso` | 4.8, 6.1, 4.9, 7.8, 6.5 | 8.4, 7.2, 9.5, 8.2, 7.9 | 5.5, 5.8, 5.6, 7.2, 6.5 | 8.8, 9.2, 9.2, 10.9, 10.0 | 13.7, 11.8, 14.1, 12.7, 13.2 |
| each pigment on its own wash | ≥ 4.5 | ≥ 5.1 | ≥ 5.1 | ≥ 7.5 | ≥ 8.4 |
| `ink` on `selected` / `text-selection` | 13.4 / 11.4 | 8.9 / 6.6 | 11.7 / 9.9 | 15.8 / 12.5 | 13.5 / 7.8 |
| `ink` on `orpiment-tint` | 12.4 | 10.2 | 11.2 | 16.9 | 9.9 |
| `on-lapis` on `lapis` | 7.7 | 7.8 | 8.3 | 10.3 | 11.9 |
| `on-lapis` on `rubric` | 6.5 | 7.5 | 7.0 | 9.2 | 11.8 |
| `line-strong` on `vellum` / `gesso` | 3.3 / 3.1 | 3.5 / 3.8 | 3.6 / 3.4 | 21.0 / 21.0 | 21.0 / 21.0 |
| `line-strong` on `vellum-raised` | 3.3 | 3.1 | 3.8 | 21.0 | 21.0 |

Rules:

- Text uses only `ink`, `ink-muted`, `lapis`, `on-lapis` and the pigments. Inside `orpiment-tint` highlights text is always `ink` (green and ochre text drop below 4.5:1 there).
- On `selected` rows text is `ink`, `ink-muted` or `lapis`; pigments appear there only as glyphs, which need 3:1. Selected text (`::selection`) is always `ink`, because `ink-muted` and the pigments drop below 4.5:1 on `text-selection`; under forced colours it keeps the system's own pair, `Highlight` with `HighlightText`. A control inside a selected row draws its boundary with `ink-muted`, because `line-strong` drops below 3:1 there.
- Pigments mark small things — glyphs, chips, thin accents, diff washes — never large areas.
- Inputs and controls draw their boundary with `line-strong`; `line` is decoration only.
- The focus ring is 2 px `lapis` with 2 px offset, following the element's radius; on a toast it is `vellum`, because `lapis` hardly shows on `ink`.
- On a filled button hover and press lay the colour of its label over the fill (`filled-hover`, `filled-pressed`), because `ink` hardly shows on `lapis` and `rubric`; the label keeps its minimum on both.
- Every theme sets its `color-scheme`, so form controls and scrollbars match; scrollbars are thin (`scrollbar-width: thin`, `scrollbar-color: var(--color-line-strong) transparent`, because a thumb is a control and needs 3:1).
- Images and PDFs keep their colours in dark mode; a setting dims them to 88 % brightness.

### Themes

- **Light** (default) and **Dark** follow the system.
- **High contrast**: `ink` `#000000` on `#FFFFFF` (dark: `#FFFFFF` on `#000000`), 2 px borders, no shadows, pigments darkened (light) or lightened (dark) to ≥ 7:1. It has a light and a dark half, which follow the system.
- **Reading room** (optional, warm, lower blue light): ground `#EFEBE3`, page `#F7F4EE`, ink `#2A2622`. Offered for long reading; not the default.
- The attribute `data-theme` on `<html>` holds the user's choice (`light`, `dark`, `high-contrast`, `reading-room`); without it the system decides. It also works on a part of the page, such as a preview of a theme.
- `prefers-contrast: more` turns the automatic theme, Light and Dark into high contrast. Someone who chose the reading room keeps it.
- `forced-colors: active` maps everything to system colours, whatever the choice; the margin rail and block glyphs keep their shapes. Hover, pressed, selected and the washes all become `Canvas` there, so components show these states by a border or an outline too.

| Token | Reading room | High contrast, light | High contrast, dark | Forced colours |
|---|---|---|---|---|
| `gesso` | `#EFEBE3` | `#FFFFFF` | `#000000` | `Canvas` |
| `vellum` | `#F7F4EE` | `#FFFFFF` | `#000000` | `Canvas` |
| `vellum-raised` | `#FBF9F5` | `#FFFFFF` | `#000000` | `Canvas` |
| `raised-border` | `transparent` | `#000000` | `#FFFFFF` | `CanvasText` |
| `bar-border` | `transparent` | `#000000` | `#FFFFFF` | `CanvasText` |
| `ink` | `#2A2622` | `#000000` | `#FFFFFF` | `CanvasText` |
| `ink-muted` | `#625A50` | `#3B4049` | `#D3D7DF` | `CanvasText` |
| `ink-faint` | `#B5ACA0` | `#6B7280` | `#8C94A3` | `GrayText` |
| `line` | `#DED7CB` | `#6B7280` | `#8C94A3` | `CanvasText` |
| `line-strong` | `#877E72` | `#000000` | `#FFFFFF` | `CanvasText` |
| `lapis` | `#2C4A97` | `#1C3A8C` | `#AFC1FF` | `LinkText` |
| `on-lapis` | `#FFFFFF` | `#FFFFFF` | `#000000` | `Canvas` |
| `verdigris` | `#22695A` | `#0F5445` | `#8FE0CB` | `CanvasText` |
| `rubric` | `#A0342A` | `#8A1F16` | `#FFAEA3` | `CanvasText` |
| `orpiment` | `#785710` | `#5F4300` | `#F5CF7A` | `CanvasText` |
| `orpiment-tint` | `#F0DDA8` | `#FFE58F` | `#54400F` | `Canvas` |
| `indigo` | `#4B3F94` | `#3A2E87` | `#CAC2FF` | `CanvasText` |
| `iron` | `#3B566D` | `#28455E` | `#B2D1E9` | `CanvasText` |
| `hover` | `ink` at 5 % | `ink` at 8 % | `ink` at 14 % | `Canvas` |
| `pressed` | `ink` at 9 % | `ink` at 14 % | `ink` at 22 % | `Canvas` |
| `filled-hover` | `on-lapis` at 8 % | `on-lapis` at 6 % | `on-lapis` at 10 % | `Canvas` |
| `filled-pressed` | `on-lapis` at 14 % | `on-lapis` at 11 % | `on-lapis` at 16 % | `Canvas` |
| `selected` | `#E3E3E5` | `#DBDFED` | `#2A2E3D` | `Canvas` |
| `text-selection` | `#CED2DD` | `#BFC8DF` | `#4A516B` | `Highlight` |
| `scrim` | `rgba(42,38,34,.32)` | `rgba(0,0,0,.6)` | `rgba(0,0,0,.72)` | unchanged |
| `verdigris-wash` | `#E2E6DF` | `#E7EEEC` | `#1D2D29` | `Canvas` |
| `rubric-wash` | `#EEE1DA` | `#F3E9E8` | `#332321` | `Canvas` |
| `lapis-wash` | `#E3E3E5` | `#E8EBF4` | `#232733` | `Canvas` |
| `orpiment-wash` | `#EAE4D8` | `#EFECE6` | `#312918` | `Canvas` |
| `indigo-wash` | `#E6E2E5` | `#EBEAF3` | `#282733` | `Canvas` |
| `iron-wash` | `#E4E4E1` | `#EAECEF` | `#242A2F` | `Canvas` |

Shadows in the reading room are those of the light theme in the colour of its ink; high contrast has none, its 2 px `raised-border` separates the layers.

All colours are CSS custom properties (`--color-ink`, …) in `packages/ui/src/tokens.css`, generated by `pnpm tokens:generate` from one token file (`packages/ui/tokens.json`), which the reference screens use too. Tests recompute every contrast in this document from it and keep the tables equal to it. Components never use raw values.

### Names in the code

The token file also holds the type scale, the weights 400, 500 and 700 of the interface typeface, the base spacing unit, radii, shadows, layers, breakpoints and motion. The sizes of components and panes stay in this document and in [components.md](components.md). The names of the properties follow Tailwind's:

| Property | Tokens |
|---|---|
| `--color-…` | the colours above |
| `--font-…` | `ui`, `writing`, `code` |
| `--text-…`, with `--text-…--line-height` and `--text-…--font-weight` | the type scale; smaller sizes below 600 px |
| `--spacing` | the base unit, 4 px at the default text size |
| `--radius-…` | `chip`, `button`, `popover`, `dialog`, `sheet` |
| `--shadow-…` | `popover`, `dialog` |
| `--border-width-default` | 1 px, in high contrast 2 px |
| `--duration-…` | `press`, `state`, `popover`, `panel`, `formulate` |
| `--ease-…` | `enter`, `leave`, `move` |
| `--layer-…` | `bar`, `sidebar`, `popover`, `dialog`, `palette`, `toast`, `tooltip` |

The breakpoints have no property, because a media query cannot read one; the generator writes them into its media queries.

Styles are Tailwind classes on the element. `packages/ui/src/theme.css`, generated from the same file, hands the tokens on to Tailwind, whose own theme is never imported: a colour, type step, radius or shadow that is no token has no class. Numbers and square brackets (`z-50`, `border-2`, `opacity-50`, `rounded-[7px]`) work all the same, so reviews look for them. A class refers to the property, not to its value, so it follows every theme, also that of a part of the page.

| Class | Token |
|---|---|
| `bg-vellum`, `text-ink-muted`, `border-line`, `fill-lapis`, `font-writing`, `rounded-button`, `shadow-popover`, `ease-enter` | the property of the same name |
| `text-ui-small` | size, line height and weight of that step; `font-medium` after it changes the weight |
| `p-3`, `gap-2`, `min-h-8` | 3, 2 and 8 times `--spacing` |
| `border` | `--border-width-default` |
| `duration-state` | `--duration-state` |
| `z-bar` | `--layer-bar` |
| `tablet:`, `desktop:`, `wide:` | from 600, 1024 and 1440 px on |

A size that this document or components.md gives in px and that must not grow with the text (the width of a pane, a page margin) stands in square brackets: `w-[264px]`. Only logical sides (`ps-4`, `me-2`, `text-end`), never `pl-4` or `text-left`; a test reads the built stylesheet for physical ones.

## Typography

### Typefaces

| Role | Typeface | Notes |
|---|---|---|
| Interface | Atkinson Hyperlegible Next, variable | Weights 400, 500, 700; designed for legibility, distinctive letterforms |
| Writing (sketch, text, question line, headings) | Source Serif 4, variable with optical sizes | `font-optical-sizing: auto`; the optical size follows the font size |
| Code and LaTeX source | IBM Plex Mono | Regular only. Only for code and formula source — never for labels or numbers |
| Mathematics | KaTeX fonts | Inherit size from the surrounding text |

The files come from the npm packages of Fontsource (SIL OFL 1.1), one WOFF2 file per script and style. A browser loads a file only when a page shows a character of its script: Latin for every page, then Latin Extended, Greek (monotonic, Source Serif 4 only), Cyrillic and Vietnamese (Source Serif 4 and IBM Plex Mono).

While a file loads, a font of the user's system stands in for it, scaled for each weight so that text takes the same width (within 2 % at every step of the type scale) and the same line height:

| Typeface | Stand-ins, in this order |
|---|---|
| Atkinson Hyperlegible Next | Arial (Linux: Liberation Sans), Roboto |
| Source Serif 4 | Georgia, Noto Serif, Times New Roman (Linux: Liberation Serif) |
| IBM Plex Mono | Courier New (Linux: Liberation Mono) |

Two stylesheets hold this: `font-stand-ins.css`, which the app's first stylesheet contains, and `fonts.css` with the files, which the script loads as the first thing it does (`apps/web/src/typefaces.ts`). The reason is Safari: it paints nothing as long as the page knows a font file that has not loaded, also one the page does not need. On the iPad a visitor whose script was slow looked at an empty page for 16 s; with the stand-ins alone the bar stood there after 0.08 s (M00-07b, 2027-01-01). Once something has been painted, files that are missing hold nothing up (Playwright's WebKit). So no stylesheet that `index.html` links may name a font file; `stylesheet.test.ts` and `e2e/first-paint.spec.ts` check it. The name in the bar therefore always starts in its stand-in and changes as soon as the script has run: on later visits about 50 ms later than before in Chromium and Firefox and 30 ms in WebKit (medians of nine visits on loopback, 2027-01-01).

**The first view waits for its typefaces, for 200 ms at most** from the start of the script. A stand-in that is up to 2 % wider or narrower moves a centred line by a few pixels when the file arrives, and the budget for that is none ([quality.md](../tech/quality.md#performance-budgets)). The wait costs next to nothing, because the script asks for the files before the page needs them: on later visits the heading stands there after 40 ms instead of 36, with the processor slowed down four times after 134 instead of 138, on a first visit over 4G after 742 instead of 666, and in its typeface each time (Chromium, 2027-01-02). On a slower line the view appears in the stand-ins, and its lines may move by those few pixels once.

The browser test of `packages/ui` measures the stand-ins the machine has; in CI those are the Liberation fonts. The other ratios were measured once in Chromium, Firefox and WebKit (2026-12-24): Roboto and Noto Serif with their own files, Georgia with Gelasio, which has the same widths.

Known gaps of these files: Source Serif 4 has no small capitals (`smcp`), no superscript figures (`sups`), and lacks ‡, ⁴, →, ≠, ≤, the narrow no-break space (U+202F) and the non-breaking hyphen (U+2011), which come from a stand-in. M03 decides how citation styles that prescribe small capitals get true ones; own subsets of the font would need another name, because "Source" (like "Plex") is a reserved font name.

### Scale

| Token | Font | Size / line height | Weight | Use |
|---|---|---|---|---|
| `ui-caption` | Interface | 12 / 16 | 400 | Counts, timestamps, keycaps |
| `ui-small` | Interface | 13 / 18 | 400, 500 | Secondary labels, compact buttons, sidebar meta |
| `ui-body` | Interface | 15 / 22 | 400, 500 | Default interface text, menus, buttons |
| `ui-title` | Interface | 17 / 24 | 500 | Dialog titles, panel headings; what is typed into a field for a finger (400) |
| `ui-heading` | Interface | 20 / 28 | 700 | Settings and help page titles |
| `write-body` | Serif | 18 / 29 desktop, 17 / 27 phone | 400 | Prose |
| `write-sketch` | Serif | 17 / 26 desktop, 17 / 26 phone | 400 | Sketch blocks |
| `write-h1` … `write-h4` | Serif | 26 / 34, 22 / 30, 19 / 28, 18 / 28 | 600 | Section headings by level |
| `write-question` | Serif, display optical size | 32 / 40 desktop, 26 / 34 phone | 500 | The research question — the one large typographic moment |
| `write-note` | Serif | 15 / 22 | 400 | Footnotes, captions, block quotes |

Sizes are defined in `rem` so OS text size and the user's text-size setting scale everything together.

### Details

- **Measure**: prose 60–72 characters: normal 66 ch, narrow 54, wide 80; sketch rows up to 80 ch (the [appearance panel](components.md#appearance-panel-aa)).
- **Wrapping**: `text-wrap: balance` for headings and the question line; `text-wrap: pretty` for prose where supported. `hyphens: auto` in prose with the block's `lang`, at most two consecutive hyphenated lines (`hyphenate-limit-lines`), never in headings.
- **Numbers**: proportional lining figures in prose; `tabular-nums` in tables, counts, outline numbers, timestamps and the margin rail.
- **Features**: kerning and standard ligatures on; discretionary ligatures off; small caps only where a citation style prescribes them (`font-variant-caps`, never fake small caps).
- **Punctuation**: language-correct quotes and spaces ([../tech/i18n.md](../tech/i18n.md)); `hanging-punctuation: first` for block quotes where supported.
- **Paragraphs**: spacing between paragraphs (0.6 em) by default; "book style" (first-line indent 1.5 em, no spacing) as an option for long texts.
- **Links in prose**: `lapis`, underline 1 px at 0.18 em offset; visited links look the same.
- **Citations in prose**: the rendered citation in `ink` with a 1 px dotted `iron` underline (author-date styles) or a superscript numeral (note styles); never a pill.
- **Caret** `lapis`, 2 px; **selection** `text-selection`.
- **Font loading**: self-hosted, subset per script, `font-display: swap` with metric-matched fallbacks (`size-adjust`, `ascent-override`; the table under [Typefaces](#typefaces)) so swapping fonts never shifts layout.
- Writing-font options: Source Serif 4 (default), Literata, Atkinson Hyperlegible Next, Noto Serif, system serif. Text size 14–28 px. Line spacing: normal is the line height of each step above, tight 0.92 and wide 1.18 times as much, in whole pixels. Spacing of letters, words and paragraphs has no control of its own, but text that a user's style sheet spaces as WCAG 1.4.12 says is not cut off.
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
| Icon | 16 in text rows and beside a label (the chevron of a select), 20 in bars | 22 |
| Icon buttons | 28 × 28 | 44 × 44 |

### Shape

- Radius by hierarchy: 0 for the page surface, 4 px chips and inputs, 6 px buttons, 8 px menus, popovers and canvas cards, 12 px dialogs, 16 px top corners of phone sheets.
- Nested radii: inner radius = outer radius − padding (minimum 2 px).
- Elevation only for floating layers. Light: popovers `0 1px 2px rgba(20,24,33,.06), 0 8px 24px rgba(20,24,33,.12)`; dialogs `0 2px 6px rgba(20,24,33,.08), 0 24px 56px rgba(20,24,33,.18)`. Dark: `vellum-raised` plus a 1 px border in the colour of `line` and a faint shadow, popovers `0 12px 32px rgba(0,0,0,.4)`, dialogs `0 16px 48px rgba(0,0,0,.5)`. Static content has no shadow.
- Layers (`z-index`): sticky bars 10, overlay sidebar 20, popovers and menus 30, sheets and dialogs 40 (and the lists opened inside them), command palette 45, toasts 50, tooltips 60.

### Breakpoints and containers

Layouts switch at 600, 1024 and 1440 px ([principles-and-layout.md](principles-and-layout.md#breakpoints-and-layouts)); inside panes, components use container queries (`@container`) so a split pane behaves like the narrower layout it effectively is.

## Motion

- **Durations**: 90 ms (press feedback), 120 ms (state changes), 180 ms (popovers and menus, which fade in and are gone at once, and toasts, which rise 8 px as well; segmented control), 240 ms (panels, column shift; dialogs and sheets, which are gone at once as well), 320 ms (Formulate).
- **Easing**: entering `cubic-bezier(.2,0,0,1)`, leaving `cubic-bezier(.4,0,1,1)`, moving `cubic-bezier(.3,0,.2,1)`. Drag-and-drop settles with a critically damped spring (no overshoot).
- **What moves**: only `transform` and `opacity`; layout never animates. Every animation is interruptible; a new action cancels the old animation from its current state.
- Motion only answers user actions, with two deliberate moments:
  1. **Formulate**: in split view, sent blocks lift from the sketch and settle as paragraphs in the text column (320 ms, 24 ms stagger, at most six blocks animate; more appear together). This is the product's characteristic motion.
  2. **First question**: after Enter, the question line settles into the header (240 ms).
- View switches are instant; only the segmented control's indicator slides (180 ms).
- A button that waits for the network shows a ring that turns once a second at a steady speed, the one movement that goes on by itself; with reduced motion it stands still.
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
- **Utility icons**: Lucide (ISC licence), drawn with `nonScalingStroke` at 1.5 px so 16, 20 and 22 px icons share one weight, set once at the root of the app; sizes in `rem`, so icons grow with the text.
- Icons align optically to the cap height of adjacent text; icon-only buttons always have an accessible name and, unless disabled, a tooltip.

## Signature element: the margin rail

- A 44 px column beside the text column (right in left-to-right scripts, left in right-to-left), aligned with the first baseline of each paragraph.
- Up to three markers per paragraph, by priority: check finding, origin (AI-suggested, imported, pasted), versions (only if more than one), sources, comments, derived-from link. More markers collapse into "+n".
- Markers are 16 px glyphs in `ink-muted` with a 28 px hit area; the paragraph's markers brighten to `ink` while the caret is in it; findings use `rubric`.
- Hover or focus expands a marker into a small card (180 ms); click or Enter opens the inspector tab. Keyboard: Mod+Alt+→ moves focus from the paragraph to its markers, Esc returns.
- On phones the rail collapses into one trailing marker after the paragraph; tapping opens a bottom sheet.
- Randnummern, when enabled, sit in the opposite margin in `ink-muted` tabular figures.

## Imagery, app icon and sound

- No illustrations, stock imagery or mascots. Empty states are typographic.
- **App icon**: a vellum-white page with a single lapis margin mark on a gesso ground; maskable variant with the 80 % safe zone; monochrome variant for Android themed icons. All of them and the mark in the bar are one drawing, `packages/ui/src/app-mark-shape.ts`; the icons give the page an edge in `line-strong`, which shows on any home screen, and the monochrome variant has heavier lines. The favicon alone has a drawing of its own on a grid of 16, whose edges fall on whole pixels: a page in `vellum` with an edge in `ink` and the lapis mark, which shows on light and dark tabs alike.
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
