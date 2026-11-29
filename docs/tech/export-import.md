# Export and import

The last step of the workflow is moving the work into Word, LaTeX, Typst or PDF for final layout — or handing over a clean skeleton to write there. Exports must be faithful, consistent across formats and open without warnings.

## Pipeline

```
Project (LoroDoc)
  → Builder: scope, layers, numbering, cross-reference labels, term expansion, Randnummern
  → Citation pass: citeproc-js over all citations in document order
  → SDM (scholarly document model, plain JSON)
  → Writer: docx | LaTeX | Typst(→PDF) | Markdown | HTML | Pandoc AST (→ optional pandoc.wasm)
  → Packager: single file or ZIP with media, .bib/.json, style, README
```

Everything runs in the export worker; the UI shows progress for long documents and a preview (PDF via Typst, HTML for others).

## Scholarly document model (SDM)

Defined with zod in `packages/export/src/sdm.ts`:

- `Document { meta, frontMatter, body: Section[], backMatter, settings }`
- `meta`: title, subtitle, authors, date, language, keywords, template fields (university, faculty, course, supervisor, student ID — stored locally only, never sent anywhere).
- `Section { id, level, number, title, blocks: Block[], children: Section[] }`
- `Block`: `Paragraph { id, inlines, randnummer? }`, `List`, `Quote`, `Equation { id, tex, number }`, `Figure { id, src, alt, caption, number }`, `Table`, `Theorem { kind, number, title, blocks }`, `Code`, `DerivationBlock`, `DebateBlock` (rendered per template), `SketchItem` (only in skeleton export), `Comment` (for skeleton export), `PageBreak`.
- `Inline`: `Text { text, marks }`, `Citation { clusterId, rendered, refs }`, `FootnoteRef { id, blocks }`, `Math { tex }`, `CrossRef { targetId, label }`, `TermRef { termId, display }`, `Link`, `LineBreak`, `Span { lang }`.
- `backMatter`: bibliography (rendered entries), abbreviation list, glossary, norm index, appendices.

## Citations: one engine

citeproc-js renders every citation and the bibliography once per export; all writers consume the rendered result, so citations are identical in every format. Note styles produce footnotes; author-date styles produce inline text.

Format-specific choices:

| Format | Default | Alternative |
|---|---|---|
| Word | Rendered text (footnotes for note styles) | — |
| LaTeX | Native biblatex commands + `.bib` with a style mapping (APA → biblatex-apa, Chicago → biblatex-chicago, German legal → a jurisprudence biblatex style verified on CTAN in M06, others → `verbose`/`authoryear`) | Pre-rendered citations (exactly the CSL output, no biblatex) |
| Typst/PDF | Pre-rendered citations and bibliography | Native Typst bibliography with the same `.csl` |
| Markdown | Pandoc citation syntax + CSL-JSON + `.csl` file | — |
| HTML | Rendered text, footnotes as linked endnotes | — |

## Formats

### Word (.docx) — EXP-02

- Library: `docx` (MIT). Styles from the export preset: Normal, Heading 1–6 (outline numbering through Word numbering definitions), Footnote Text, Caption, Quote, Bibliography, Key Statement (skeleton), TOC field (updates on open).
- Footnotes as real Word footnotes; cross-references as bookmarks and internal hyperlinks; figures and tables with captions.
- **Equations**: TeX → MathML (Temml or KaTeX's MathML output) → OMML (mathml2omml) inserted as Office Math; fallback to an image with alt text when conversion fails (reported).
- Page setup per preset: paper size, margins (including a *Korrekturrand*), line spacing, fonts; section breaks for roman page numbers in front matter and arabic in the body; headers/footers with page numbers.
- Language tags per paragraph/run for spellcheck and hyphenation in Word.
- Randnummern: number in the outer margin via a narrow text frame anchored to the paragraph (spike in M06; fallback: bold number with hanging indent).
- Validation in CI: unzip and schema-sanity checks of `document.xml`, `footnotes.xml`, `styles.xml`; LibreOffice headless converts each golden export to PDF without errors.

### LaTeX — EXP-03

- Output: ZIP with `main.tex`, `references.bib`, `media/`, `latexmkrc`, `README.md` (how to compile).
- Engine: LuaLaTeX by default (Unicode, `fontspec`, `babel` with the content language); pdfLaTeX-compatible output is an option for ASCII-safe projects.
- Classes: `article`, `report`, `book`, KOMA-Script (`scrartcl`, `scrreprt`, `scrbook`) for German presets.
- Escaping of `\ { } $ & # ^ _ % ~` in text; math passed through verbatim; non-breaking spaces as `~`.
- `\label{sec:…}`/`\ref`, `\eqref`, `cleveref` optional; `amsmath` `align` for derivations; `amsthm` theorem environments; Randnummern via a small macro on `\marginnote`.
- CI compiles every golden export with Tectonic.

### Typst and PDF — EXP-04, EXP-07

- Own writer to `.typ`; templates as Typst files per preset (bundled, no network packages).
- **Math**: LaTeX → Typst math conversion. M06 spike compares a JS converter (`tex2typst`) with the Typst package `mitex` bundled offline; choose by fidelity on the formula corpus in `fixtures/math/`.
- PDF compiled in the browser with typst.ts (WASM) in the export worker, with bundled fonts. Tagged PDF / PDF/UA output when the bundled Typst version supports it (verify in M06).
- CI compiles `.typ` exports with the Typst CLI as a cross-check.

### Markdown — EXP-05

Pandoc-flavoured Markdown (the mirror dialect without IDs unless "keep IDs" is chosen), plus CSL-JSON, the `.csl` style and media. CI renders golden exports with `pandoc --citeproc` and compares text output.

### HTML — EXP-06

Self-contained file (inline CSS, embedded images up to a size limit, else ZIP), semantic and accessible, print stylesheet, footnotes as endnotes with back-links, no scripts.

### Optional Pandoc module — EXP-08, IMP-02/03

- `pandoc.wasm` (official Pandoc WebAssembly build, GPL-2.0-or-later) is **not** part of the app bundle. On "More formats…" the user can download it (≈ tens of MB) from Scholion's own static host; it is cached offline afterwards. The dialog states its licence and links to its source.
- The app writes Pandoc's JSON AST from the SDM, then runs Pandoc in a worker (WASI) for ODT, EPUB, JATS, RTF, and for imports of docx, LaTeX and ODT.
- Native-store mobile builds do not include the module (ADR-007, ADR-010).

### Structure and library formats — EXP-10

OPML (outline with key statements as notes), JSON Canvas (boards), CSL-JSON, BibLaTeX/BibTeX, RIS (library).

## Skeleton export ("Gerüst") — EXP-09

For authors who write the final text in Word or LaTeX:

- Numbered outline with section titles, the key statement of each section (style "Key Statement"), sketch blocks as bulleted placeholders *or* as comments (Word comments / LaTeX `% ` comments or `\todo{}`), existing prose included or omitted, citations kept (rendered in Word, `\autocite` in LaTeX).
- Re-import of the edited file as a change set is P2 (IMP-05).

## Export presets and templates

A preset is data (`packages/export/presets/<id>.json`): page geometry, fonts and sizes, spacing, alignment, hyphenation, heading styles and numbering, citation style, front matter (title page fields, table of contents, list of abbreviations), back matter (bibliography, norm index, appendix, declaration of authorship text supplied by the user), page numbering scheme, LaTeX class options, Typst template. Presets ship with the discipline packs ([../product/discipline-packs.md](../product/discipline-packs.md)) and can be duplicated and edited in the UI. Faculty requirements differ, so every value is editable and the UI says so.

## Submission check — CHK-02

Before export (and on demand): word/character count with or without footnotes against the brief's limit, estimated page count for the preset, required parts present (title page, table of contents, bibliography, declaration), all checks of severity *warning* resolved or acknowledged, open todos, dangling citations, missing alt texts, abbreviation list complete. Results list with "Go to" actions; export is never blocked, only informed.

## Review package — EXP-12

- One self-contained HTML file with the selected scope, rendered citations and a small inline script that lets reviewers select text and add comments (no network, strict CSP meta tag).
- Comments are kept in memory and saved with "Download comments" as a JSON file (reviewer name, timestamp, target IDs, quoted text).
- Importing that file in Scholion creates comments with origin `reviewer:<name>`, anchored by IDs and the quoted text.

## Import

| Source | Mapping |
|---|---|
| Scholion archive (`.scholion`) | Complete project; IDs kept; offers "import as copy" if the project ID exists |
| Project folder without `.scholion/` (hand-made or from another tool) | Mirror parsed into a new project; IDs from markers where present |
| Markdown files / Obsidian vault | Headings → sections; lists → sketch items (markers recognized); paragraphs → prose; `[[links]]` → note links (notes created from linked files); front matter kept as note metadata |
| Word (.docx) | Via mammoth (BSD-2) or the Pandoc module: headings → sections, paragraphs → prose, footnotes → footnotes, comments → notes, images → attachments |
| LaTeX | Pandoc module only (P2) |
| OPML | Outline → sections and sketch items |
| JSON Canvas | Board with text cards; file references resolved where they point into the project |
| BibTeX/RIS/CSL-JSON | See [references.md](references.md#importing-libraries) |

Every import creates a snapshot first and reports what was mapped, approximated or skipped.

## Tests

- Golden files: each sample project exported to every P0/P1 format; text-normalized comparisons (docx XML parts, LaTeX source, Typst source, Markdown, HTML).
- External validators in CI: LibreOffice headless (docx), Tectonic (LaTeX), Typst CLI (Typst), Pandoc (Markdown with citeproc).
- Cross-format citation identity: the rendered citation strings must match across docx, Typst/PDF text and HTML for the same project and style.
- Round trips: Markdown export → import → export is identical; OPML and JSON Canvas round-trip.
