# M03 — Sources

**Goal:** add, organize and cite sources correctly in any style, including German legal citation, with excerpts and PDF reading.

**Feature IDs:** SKZ-03 (citations), SKZ-09 (identifiers), SRC-01…10, SRC-12, SRC-05 (web API part), SRC-08 (bibliography), APP-21.

**Specs:** [references.md](../tech/references.md).

## Tasks

- [ ] **M03-01 Source model.** CSL-JSON schema with Scholion and legal extensions; citekey generation and editing with reference updates.
- [ ] **M03-02 Library view.** On phones, Sources joins the [bottom navigation](../ux/components.md#bottom-navigation-phone). List and table, search, filters, sort, tags, reading status, rating; detail pane; 10,000-item performance.
- [ ] **M03-03 Smart add field.** Identifier detection (DOI, arXiv, ISBN, PMID, URL, BibTeX/RIS text); opt-in network prompt per service; lookups with recorded fixtures; network log entries.
- [ ] **M03-04 Manual forms.** Type-aware forms incl. legal case, statute, commentary entry, parliamentary paper, thesis, web page.
- [ ] **M03-05 Import.** BibTeX/BibLaTeX, RIS, CSL-JSON with mapping tables per source program; import report; duplicate detection and merge.
- [ ] **M03-06 Zotero web API.** Read-only key, choose collections, incremental update.
- [ ] **M03-07 Citation node and picker.** `@` picker, multiple refs, locators (table in references.md), prefix/suffix, suppress author, in-text mode; editing an existing citation.
- [ ] **M03-08 citeproc integration.** Engine per style/locale; document-order processing across sections; incremental visible updates; full pass in worker; note styles → automatic footnotes. Styles that prescribe small capitals need true ones, which the shipped Source Serif 4 files lack ([design-system.md](../ux/design-system.md#typefaces)): decide on a source for them and for the missing characters.
- [ ] **M03-09 Styles.** Bundled curated styles pinned at build; style picker with preview; import `.csl` (file/URL) with validation; Rn. term override for the law pack.
- [ ] **M03-10 Bibliography.** Rendering with pack rules (German legal exclusions); preview panel.
- [ ] **M03-11 Excerpts.** Per-source excerpts (quote, paraphrase, note) with pinpoints; drag into sketch/text with citation.
- [ ] **M03-12 PDF reader.** PDF.js viewer (lazy), highlights → excerpts with page anchors and text-quote selectors, page-label offset.
- [ ] **M03-13 Mirror.** `sources/library.json`, `library.bib`, `excerpts/<citekey>.md`; round-trip tests.
- [ ] **M03-13a Drop anything (APP-21).** Full-window drop target naming the action; PDF → source with attachment, image → figure, BibTeX/RIS/CSL-JSON → import, Markdown/Word → import offer, archive → open.
- [ ] **M03-14 Tests.** Golden citation outputs for 50 sources in Juristische Zitierweise (Stüber), APA 7, Chicago notes; scenario 5; ibid/ebd. sequences across sections.

## Demo script

1. Paste a DOI, an ISBN and an arXiv ID; metadata appears after allowing the lookup once.
2. Import a Zotero BibTeX export; review the import report; merge a duplicate.
3. Cite a court decision with Rn./page pinpoint in German legal style: footnotes appear; switch to APA: in-text citations appear.
4. Highlight a PDF passage; drag the excerpt into the sketch; the citation with page comes along.

## Exit criteria

- Golden citation tests pass in three styles; offline mode with all network features off works; en/de complete.
