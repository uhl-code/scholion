# M02 — Text

**Goal:** turn the sketch into scholarly prose with footnotes, mathematics, tables, figures and cross-references, in a focused writing environment that stays fast for long works.

**Feature IDs:** SKZ-10, TXT-01…11 (rail basics), TXT-13, TXT-15, TXT-16, TXT-18 (spellcheck), TXT-20 (engine), TXT-21, APP-20, I18N-02.

**Specs:** [editor](../tech/editor.md), [i18n typography](../tech/i18n.md#typography-per-language), [design system margin rail](../ux/design-system.md#signature-element-the-margin-rail).

## Tasks

- [ ] **M02-01 Prose schema and binding.** Nodes and marks from [editor.md](../tech/editor.md#prose-schema) with IDs; the binding M00-11j decides on, per section, with a property test that caret, selection and sentence anchors survive random edits, undo and another device's changes, and that no typed word is lost when paragraphs are split or joined at the same time (M00-11a, M00-11f); Markdown serialization in `packages/markdown` with golden round-trip tests for every node.
- [ ] **M02-02 Text view.** With it the view switcher in the top bar, in the look of the `SegmentedControl` (M00-06b), without labels below 900 px and with them in tooltips; decide first whether it is that component or a row of links ([components.md](../ux/components.md#segmented-control-and-tabs)). Continuous sections with virtualization (static HTML far from viewport; within a section the browser skips paragraphs off screen, except those around the caret and at both ends, as the M00-11a spike does, checked with find in page on the iPad — and with a screen reader once someone can (D-14) —, the text not jumping when the caret is placed near a screen edge, [ADR-0003](../decisions/0003-crdt-loro.md#typing-latency-m00-11a-limit-missed-the-binding-is-the-largest-part-left)), headings bound to the outline, per-section word count, empty-section placeholder.
- [ ] **M02-03 Split view.** Sketch | Text for the current section, synchronized scrolling by section, phone toggle.
- [ ] **M02-04 Formulate.** Mod+Enter and drag from sketch to text create scaffold paragraphs with `derivedFrom`; the Formulate motion (reduced-motion fallback); toast with the same verb.
- [ ] **M02-05 Footnotes.** Inline footnote node with popover editor, renumbering, footnote panel, keyboard access.
- [ ] **M02-06 Mathematics.** KaTeX rendering, inline and display, source + MathLive editing, numbering and labels, mhchem; lazy loading.
- [ ] **M02-07 Tables and figures.** Tiptap table nodes with caption and label; CSV paste; figures from local images as attachments with required alt text and caption.
- [ ] **M02-08 Cross-references.** `crossRef` node with picker (Mod+Alt+R); live labels for sections, figures, tables, equations, theorems, Randnummern.
- [ ] **M02-09 Theorem environments and code.** Theorem-like blocks with numbering; code blocks with Shiki (lazy).
- [ ] **M02-10 Randnummern mode.** Per-project toggle; margin numbers; referencing.
- [ ] **M02-11 Typography automation.** Language-aware quotes, NBSP rules, dashes, ellipsis; undo restores literal input; never in code/math/URLs; IME-safe.
- [ ] **M02-12 Content language.** Project language, block/span overrides (`lang` mark), spellcheck attributes, hyphenation CSS.
- [ ] **M02-13 Focus mode.** Mod+., chrome hidden, typewriter scrolling option, line-length setting.
- [ ] **M02-14 Counts and budgets.** Words/characters per section and total, with/without footnotes; budget meter in section info.
- [ ] **M02-15 Margin rail (basic).** Rail component with derived-from and placeholder markers; phone collapse; keyboard access.
- [ ] **M02-16 Paste and copy.** HTML (Word/Docs/LibreOffice fixtures), Markdown, plain text; own clipboard format; copy with rendered citations placeholder.
- [ ] **M02-17 Mirror for prose.** Section files with key statement, sketch and prose; deterministic generation tests.
- [ ] **M02-17a Selection toolbar (APP-20).** Per [components.md](../ux/components.md#selection-toolbar); touch and keyboard (Alt+F10).
- [ ] **M02-17b Find and replace (TXT-21).** Find bar per [components.md](../ux/components.md#find-and-replace-bar); section, view and project scope; replace all as one undo step.
- [ ] **M02-17c Text snippets engine (TXT-20).** `;;` picker, placeholders with Tab, own snippets from a selection; pack snippet sets follow in M10.
- [ ] **M02-18 Tests and performance.** Scenarios 3 and 4; 100,000-word project typing p95 ≤ 16 ms; open ≤ 1.0 s; IME tests.

## Demo script

1. Split view on the laptop: formulate a section from five sketch blocks; write two paragraphs with a footnote and an inline formula.
2. Add a display equation with a number and reference it from text; reorder sections; the reference label updates.
3. Insert a table from pasted CSV and a figure with alt text.
4. Paste a passage with footnotes from a Word document; footnotes survive.
5. On the iPad: focus mode, type a page in German; quotes and non-breaking spaces are correct.

## Exit criteria

- Markdown round trip lossless for all node types; performance budgets met; en/de complete; axe clean.
