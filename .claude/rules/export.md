---
paths:
  - "packages/export/**"
  - "packages/citations/**"
---

# Export and citation rules

Specs: [export-import](../../docs/tech/export-import.md), [references](../../docs/tech/references.md), ADR-0007.

- One citation engine: citeproc-js renders every citation and bibliography once per export; writers receive rendered clusters and never format citations themselves.
- Writers take only the scholarly document model (SDM) as input — never Loro or editor state.
- Escaping is per format and tested with hostile input (LaTeX specials, Typst markup characters, XML entities, RTL and combining characters).
- Each writer has golden files for the sample projects; CI validates outputs with LibreOffice, Tectonic, the Typst CLI and Pandoc (nightly).
- Long documents build in the export worker with progress and cancel; WASM engines load lazily.
- Legal citation details (Rn., *Bearbeiter*, court decisions, exclusions from the bibliography) follow the law pack; test them with the German legal style.
- Math: TeX is the source; Word gets OMML via MathML, with an image fallback that is reported, never silent.
- Lookups (DOI, ISBN, PMID, arXiv, Zotero) are opt-in per service, logged, cached, and tested only with recorded fixtures.
