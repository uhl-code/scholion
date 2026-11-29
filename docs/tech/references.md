# Sources and citations

## Data

- Each source is a **CSL-JSON item** (`csl`) plus Scholion fields (see `Source` in [data-model.md](data-model.md)). The CSL `id` equals the citekey, so exported Markdown works with Pandoc `--citeproc` unchanged; the internal `src-…` ID is stored as `x-scholion-id`.
- Supported CSL types with tailored forms: `article-journal`, `article-magazine`, `article-newspaper`, `book`, `chapter`, `entry-encyclopedia` (also commentaries), `paper-conference`, `report`, `thesis`, `webpage`, `post-weblog`, `dataset`, `software`, `legal_case`, `legislation`, `bill` (parliamentary papers), `manuscript`, `interview`, `standard`. Other types are editable through a generic form.
- German legal additions (`x-scholion-legal`): `citedAs` ("zitiert als"), `commentary` (`workShort` e.g. "MüKoStGB", `normCommented` e.g. "§ 242", `bearbeiter` as CSL `author` of the entry, editors as `editor`), court decision fields mapped to CSL (`authority` = court, `genre` = "Urt."/"Beschl.", `number` = Aktenzeichen, `container-title` = reporter e.g. "BGHSt", `volume`, `page`, `issued`), optional `ECLI`.
- In `sources/library.json` the Scholion fields of `Source` live in an `x-scholion` object on each item (`tags`, `readingStatus`, `rating`, `origin`, `attachments`, `addedAt`) together with an optional `verify` note. A source with a `verify` note shows a warning badge, and the check "unverified source cited" lists it (used for sources proposed by AI and for test data).
- **Citekeys**: `<firstauthor><year><firstsignificanttitleword>` lowercased and ASCII-folded (`kellogg1988attentional`); court decisions from reporter, volume and page (`bghst7-252`); a/b/c suffix on collision. Users can edit citekeys; references update.

## Adding sources

One input field accepts anything; the parser decides:

| Input | Handling |
|---|---|
| DOI (bare, `doi:` or URL form) | Lookup (opt-in) |
| arXiv ID (`2506.08872`, `arXiv:…`) | Converted to the DataCite DOI `10.48550/arXiv.<id>` and looked up |
| ISBN-10/13 | Lookup at Open Library |
| PMID | Lookup at NCBI E-utilities |
| URL | Browser: manual form prefilled with URL and access date. Desktop app: fetch the page and read `citation_*` meta tags or JSON-LD |
| BibTeX/BibLaTeX, RIS, CSL-JSON text or file | Import |
| Anything else | Title search (opt-in, Crossref) or manual entry |

### Lookup services (client-side, opt-in per service)

| Purpose | Service and request | Notes |
|---|---|---|
| DOI metadata | `GET https://doi.org/<doi>` with `Accept: application/vnd.citationstyles.csl+json` | Covers Crossref and DataCite DOIs |
| DOI fallback, title search | `https://api.crossref.org/works/<doi>`, `…/works?query.bibliographic=` | A contact e-mail (polite pool) is sent only if the user enters one |
| ISBN | `https://openlibrary.org/api/books?bibkeys=ISBN:<isbn>&format=json&jscmd=data` | — |
| PMID | `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=<pmid>&retmode=json` | Verify CORS in M03; fallback manual |
| OpenAlex (optional) | `https://api.openalex.org/works/doi:<doi>?api_key=…` | Since February 2026 the API requires a free key; single-record lookups are free. User supplies own key. |
| Zotero web library (optional) | `https://api.zotero.org/users/<id>/items` with a read-only key | The Zotero team states the web API allows CORS from any origin |

Rules: the request sends only the identifier (plus optional e-mail); results are cached locally; every request appears in the network log; failures keep the user's input and offer manual entry. Lookup endpoints are tested with recorded fixtures, never live in CI.

## Importing libraries

- Parsers: citation-js (BibTeX/BibLaTeX, RIS, CSL-JSON). Field mapping tables live in `packages/citations/src/mapping/` with tests per source program (Zotero, Better BibTeX, Citavi, Mendeley, EndNote, JabRef).
- Import report: items added, updated, skipped, fields dropped (with reasons).
- **Duplicates**: same DOI/ISBN, or normalized title similarity ≥ 0.92 with same year → merge dialog; merging keeps all citations pointing to the surviving item.
- **Zotero**: (1) web API import of chosen collections with incremental updates via library versions; (2) desktop app: watch a Better BibTeX auto-export file (`.bib` or CSL-JSON) and update changed items; (3) Zotero's local HTTP API is reachable only from the desktop app — Zotero blocks it for web pages by design.
- **Citavi** and others: via their BibTeX or RIS export.

## Citing

- `@` opens the picker ([../ux/interaction.md](../ux/interaction.md#pickers)); a citation node holds one or more `CitationRef`s.
- Prefix ("vgl.", "so auch", "a. A."), suffix, suppress-author and in-text mode (`@key` → "Kellogg (1988)") follow the Pandoc citation model.
- In **note styles** (e.g. German legal styles, Chicago notes) every citation outside a footnote automatically becomes a footnote in display and export; citations already inside a footnote stay there.

### Locators

`LocatorLabel` values and their CSL mapping:

| Label | German | English | CSL locator |
|---|---|---|---|
| `page` | S. | p. | page |
| `margin` (Randnummer) | Rn. | mn. | `paragraph`, with the locale term overridden to "Rn." / "mn." when the law pack is active |
| `section` | § | § | section |
| `article` | Art. | art. | article-locator |
| `note` | Fn. | n. | note |
| `line` | Z. | l. | line |
| `chapter` | Kap. | ch. | chapter |
| `column` | Sp. | col. | column |
| `verse` | V. | v. | verse |
| `volume` | Bd. | vol. | volume |
| `figure` | Abb. | fig. | figure |
| `subVerbo` | Stichwort | s.v. | sub-verbo |
| `part` | Teil | pt. | part |

In Scholion Markdown the labels of the German and English columns are recognized after the citekey (`[@roxin, Rn. 12]`, `[@kellogg1988, p. 360]`); a bare number is a page.

## Rendering

- Engine: **citeproc-js**. One engine per project, style and locale; items supplied from the library; locales bundled.
- Citations are processed in document order across all sections so that *ebd./ibid.*, subsequent short forms and "(Fn. 12)" back-references are correct. Editing uses incremental `processCitationCluster` updates for visible clusters plus a debounced full pass in the export worker.
- The same engine output feeds every export format ([export-import.md](export-import.md#citations-one-engine)) so that citations are identical everywhere.
- **Bibliography** via `makeBibliography`, with pack rules applied (German legal convention: no case law, statutes or parliamentary papers in the Literaturverzeichnis).

## Styles

- Bundled, curated set (CC BY-SA, attributed, pinned to a commit of the official CSL repository at build time): Juristische Zitierweise (Stüber), Neue Juristische Wochenschrift, OSCOLA, Bluebook Law Review, APA 7, Chicago (notes-bibliography and author-date), MLA 9, Harvard (Cite Them Right), DIN ISO 690, IEEE, Vancouver, Nature, Science, American Chemical Society, AMA, Springer Basic, Elsevier Harvard, DGPs.
- Any other `.csl` can be imported from a file or a URL (opt-in network). Invalid styles show validation errors and are not activated.

## Excerpts and PDF reading

- Excerpts belong to a source and hold a kind (quote, paraphrase, own note), text, pinpoint and optional PDF anchor.
- Dragging an excerpt into the sketch creates an evidence or quote block with the citation and pinpoint; into the text, a quote with citation (or paraphrase with citation).
- **PDF reader**: PDF.js (`isEvalSupported: false`, dedicated worker) with text layer; highlights are stored as excerpts with page, rectangles and a W3C-style text-quote selector (`exact`, `prefix`, `suffix`) so they survive re-rendering. PDFs are never modified (an annotated-PDF export is P2).
- Page labels from the PDF (e.g. printed page numbers vs. PDF page index) are used for pinpoints when available; the user can set an offset per document.

## Legal norm references

- Recognizer in `packages/citations/src/legal/` for German forms (`§ 242 Abs. 1 S. 1 StGB`, `§§ 253, 255 StGB`, `Art. 2 Abs. 1 i. V. m. Art. 1 Abs. 1 GG`, `Art. 6 Abs. 1 UAbs. 1 lit. f DSGVO`), with test corpus.
- A registry maps law abbreviations to official URLs: German federal law at gesetze-im-internet.de (explicit slug per law, because slugs are not always the lowercased abbreviation), EU law at EUR-Lex by CELEX number (e.g. DSGVO = CELEX 32016R0679). Unknown abbreviations are recognized but not linked. Austrian and Swiss registries are P2.
- Optional index of norms (Normenverzeichnis) in exports.
- Norm references are plain text with a link decoration; they are not citations of library items.

## References (verified 2026-11-25)

- Zotero web API allows CORS from any origin; local API is not open to web pages: https://forums.zotero.org/discussion/comment/345958/ and https://groups.google.com/g/zotero-dev/c/7uqwWXe4YE8
- OpenAlex API keys required since 13 February 2026, free daily allowance: https://developers.openalex.org/api-reference/authentication
- CSL style "Juristische Zitierweise (Stüber)" (note style; commentaries as `entry-encyclopedia`): https://www.zotero.org/styles/juristische-zitierweise
