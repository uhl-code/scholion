# M06 — Export and import

**Goal:** faithful exports into Word, LaTeX, PDF, Markdown and HTML with identical citations; skeleton export for writing elsewhere; imports from common sources.

**Feature IDs:** EXP-01…10, EXP-12, CHK-02, CAN-04, IMP-01, IMP-02, IMP-04, TERM-01 (lists), SRC-08 (abbreviations), A11Y-04, ENC-05, ENC-06.

**Specs:** [export-import.md](../tech/export-import.md), [discipline packs](../product/discipline-packs.md).

## Tasks

- [ ] **M06-01 SDM builder.** Scope, layers, numbering, cross-ref labels, Randnummern, term expansion, front/back matter.
- [ ] **M06-02 Citation pass.** citeproc over the SDM in document order; rendered clusters and bibliography; shared by all writers.
- [ ] **M06-03 Presets.** Preset format, default presets per pack (incl. Hausarbeit DE with Korrekturrand option), preset editor UI.
- [ ] **M06-04 Word writer.** Styles, numbering, footnotes, TOC field, captions, bookmarks, language tags, page setup and numbering sections, comments for sketch layer.
- [ ] **M06-05 Word math.** TeX → MathML → OMML with fallback image + report; spike to choose MathML producer (Temml vs. KaTeX).
- [ ] **M06-06 Randnummern in Word.** Spike text-frame vs. hanging indent; implement best.
- [ ] **M06-07 LaTeX writer.** Classes and templates, escaping, math, references, theorems, derivations, biblatex mapping (verify a German legal biblatex style on CTAN) and pre-rendered alternative; ZIP with README and latexmkrc.
- [ ] **M06-08 Typst writer and PDF.** Templates, math conversion spike (tex2typst vs. bundled mitex), typst.ts in export worker with bundled fonts, preview; tagged PDF if supported.
- [ ] **M06-09 Markdown and HTML writers.** Pandoc-flavoured export with CSL-JSON and style; accessible self-contained HTML.
- [ ] **M06-10 Skeleton export.** Word and LaTeX variants per spec.
- [ ] **M06-11 Structure formats.** OPML, JSON Canvas, CSL-JSON/BibTeX/RIS export.
- [ ] **M06-12 Export dialog.** Format, scope, layers, preset, style, preview, remembered choices; progress and cancel.
- [ ] **M06-13 Submission check.** Checks per spec with go-to actions; shown before export.
- [ ] **M06-14 Review package.** HTML with comment layer and comments-file export; import into Scholion.
- [ ] **M06-15 Imports.** Markdown/Obsidian folder, docx (mammoth), OPML, JSON Canvas; snapshot before import; import report.
- [ ] **M06-16 Optional Pandoc module.** Download on request with licence notice and source link; worker integration; ODT export; docx/ODT import path.
- [ ] **M06-17 Validation in CI.** LibreOffice, Tectonic, Typst CLI, Pandoc jobs; golden files; cross-format citation identity test.
- [ ] **M06-18 Exports from encrypted projects (ENC-05, ENC-06).** Notice that exports are unencrypted; "Save as encrypted ZIP" (AES-256, zip.js) verified to open with 7-Zip; unencrypted archive only after confirmation.

## Demo script

1. Export the law sample with the Hausarbeit preset to Word; open in LibreOffice and Word: footnotes, Literaturverzeichnis without case law, Abkürzungsverzeichnis, page numbering correct.
2. Export the science sample to LaTeX and compile it; export to PDF in the app; equations and references match.
3. Export a skeleton of the humanities sample to Word and continue writing there.
4. Import an Obsidian folder and a Word document; review the import reports.

## Exit criteria

- All samples export without validator errors; citations identical across formats; exports pass accessibility structure checks.
