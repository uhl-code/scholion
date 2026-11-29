# ADR-0007: Export — own document model, one citation engine, Typst WASM, optional Pandoc

- **Status:** Accepted
- **Date:** 2026-11-25
- **Related:** [../tech/export-import.md](../tech/export-import.md), EXP-*, IMP-*

## Context

Exports to Word, LaTeX, PDF and Markdown must be faithful, identical in their citations, generated offline in the browser, and legally clean for app-store distribution.

## Decision

- Build a **scholarly document model (SDM)** from the project and write each format with an own writer: Word via the `docx` library, LaTeX, Typst, Markdown and HTML as text generators.
- **citeproc-js** renders all citations once per export; every writer uses that output (LaTeX can alternatively emit native biblatex commands).
- **PDF** via typst.ts (Typst compiled to WebAssembly) with bundled fonts and templates.
- **Pandoc** (`pandoc.wasm`, GPL) is an optional module downloaded on request for extra formats and imports; it is not part of the core bundle or native mobile store builds.
- Mathematics: TeX is the storage format; converted to OMML for Word (via MathML) and to Typst math (converter chosen in an M06 spike).

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| Pandoc for everything | Many formats, mature | Large WASM, GPL inside the bundle, less control over Word styling and legal citation details |
| LaTeX compiled in the browser (WASM TeX) | Highest typographic quality | Very large downloads, slow, package management offline |
| Server-side conversion | Simple | Violates ADR-0001 |

## Consequences

- Writers need golden tests and external validators in CI (LibreOffice, Tectonic, Typst CLI, Pandoc).
- Faculty presets are data and editable.
- The optional Pandoc module needs a licence notice and source link.
