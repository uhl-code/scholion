# Discipline packs

A discipline pack bundles templates, block-type presets, citation-style presets, checks and export presets for one scholarly culture. Packs are data, not code paths: a pack is a versioned JSON/YAML definition loaded at runtime (`packages/core/src/packs/<id>/`). Users can switch or combine packs per project. All pack texts are localized.

Pack IDs: `law-de`, `law-common`, `law-fr`, `natural-sciences`, `formal-sciences`, `humanities`, `social-sciences`; template IDs are prefixed with their pack (`law-de-hausarbeit`, `humanities-essay`, `natural-sciences-imrad` …), plus `blank`.

Pack contents:

| Part | Description |
|---|---|
| Templates | Outline skeletons with section prompts (metacognitive questions shown as placeholders) |
| Block presets | Extra block types or relabelled types (e.g. "Obersatz") mapped onto core types |
| Numbering scheme | Default outline numbering |
| Citation presets | Default CSL style(s), locator labels, bibliography rules |
| Checks | Discipline-specific check rules (enabled by default when the pack is active) |
| Export presets | Page geometry, fonts, spacing, front/back matter, LaTeX class, Typst template |
| Glossary seed | Optional list of common abbreviations (own list; no copyrighted lists copied) |
| Text snippets | Recurring phrases with placeholders in the pack's languages (TXT-20); written for the project, no copied phrase books |

## Law — German-speaking legal culture (DE, AT, CH)

**Templates**
- *Juristische Hausarbeit / Klausur (Gutachten)*: Sachverhalt (optional), Gliederung, Gutachten with per-person/per-offence structure, Ergebnis. Section prompts follow the Gutachtenstil: Obersatz → Definition → Subsumtion → Ergebnis.
- *Prüfungsschemata* as section templates, e.g. Strafrecht: Tatbestand (objektiv, subjektiv) → Rechtswidrigkeit → Schuld → Strafausschließungs-/aufhebungsgründe → Strafantrag; Zivilrecht: Anspruch entstanden → untergegangen → durchsetzbar; Öffentliches Recht: Zulässigkeit → Begründetheit. Schemata are editable data, never hard-coded.
- *Seminararbeit*, *Dissertation (Rechtswissenschaft)*, *Aufsatz (Fachzeitschrift)*, *Urteilsanmerkung*, *Kommentierung* (with Randnummern), *Gutachten (Praxis)*, *Urteilsstil* exercise.

**Tools**
- Debate tool in *Meinungsstreit* form: Problem → Ansichten (with *Vertreter*: Rspr., h. L., M. M.) → Argumente (Wortlaut, Systematik, Historie, Telos as argument kinds) → *Streitentscheid* with the "decision needed?" check (only decide if the positions lead to different results).
- Derivation template *Auslegung*: wording, systematic, historical, teleological interpretation → result.
- Norm references (§, Art.) recognised and linked to official sources; optional *Normenverzeichnis*.
- Randnummern mode; *Abkürzungsverzeichnis* generation; "zitiert als" field for commentaries and textbooks.

**Numbering**: A. / I. / 1. / a) / aa) / (1) / (a) / (aa) — configurable depth and labels.

**Citation presets**: *Juristische Zitierweise (Stüber)* (note style), NJW style; locator "Rn." mapped as described in [../tech/references.md](../tech/references.md#locators); bibliography excludes case law and statutes by convention; commentaries cited with *Bearbeiter*.

**Text snippets** (examples): "Fraglich ist, ob {Person} {Tatbestand} verwirklicht hat." · "{Merkmal} ist {Definition}." · "Hier {Subsumtion}. Folglich ist {Merkmal} gegeben." · "Die Ansichten führen zu unterschiedlichen Ergebnissen, sodass der Streit zu entscheiden ist." · "Im Ergebnis hat sich {Person} nach {Norm} strafbar gemacht."

**Checks**: quotes need pinpoint (S./Rn.), every Meinungsstreit needs an own view when results differ, "h. M." claims need at least two sources, sentences that start with "Fraglich ist" need a follow-up Ergebnis in the same section, abbreviations used but not defined.

**Export presets** (defaults, editable, because faculties differ): A4, 12 pt serif, line spacing 1.5, footnotes 10 pt single-spaced, justified, correction margin of one third of the page width on the left or right (*Korrekturrand*) as an option, Gliederung and Literaturverzeichnis with roman page numbers, Gutachten with arabic numbers.

## Law — common law (UK, US, AU, CA, IE)

- Templates: IRAC and CREAC memos, law-review article, case note, brief outline, essay answer.
- Debate rendered as issue → rule → competing interpretations → application → conclusion.
- Citation presets: OSCOLA, Bluebook (law review), AGLC, McGill (where CSL styles exist; otherwise import).
- Checks: pinpoints for case citations, signal usage consistency (see, cf., but see).

## Law — French legal culture

- Templates: *dissertation juridique* and *commentaire d'arrêt* with the *plan en deux parties* (I./II. each with A./B.), *note d'arrêt*, *mémoire*.
- Numbering: I. / A. / 1. / a).
- Checks: balance of parts (warn if one part is much longer), each part has a *chapeau* (introductory paragraph).

## Natural sciences

- Templates: IMRaD article (Introduction, Methods, Results, Discussion), letter/short communication, thesis chapter, grant proposal (aims, background, methods, work plan, risks), lab report, review/survey.
- Tools: derivations with numbered equations, units and chemistry notation, figure/table/equation numbering and cross-references, hypothesis → prediction → evidence blocks, data and code availability statements.
- Debate tool used for scientific controversies: hypothesis → evidence for/against → status of evidence.
- Citation presets: APA 7, Nature, Science, ACS, AMA, IEEE, Vancouver.
- Checks: every figure and table referenced in text, units present on quantities, equations referenced, reporting-guideline checklists as optional templates (e.g. CONSORT, PRISMA, ARRIVE as user-editable checklists, without copying copyrighted texts).

## Formal sciences (mathematics, logic, computer science)

- Templates: paper with theorem environments, proof sketch, thesis.
- Tools: theorem/lemma/proof environments, natural-deduction derivations (Fitch-style with rule names and subproof scopes), argument reconstruction in standard form, code blocks, algorithms.
- Citation presets: ACM, IEEE, AMS (where available), Springer LNCS.

## Humanities

- Templates: thesis-driven essay, seminar paper, monograph chapter, edition commentary, book review, research proposal (*Exposé*).
- Tools: *Forschungsstand* (state of research) block with positions, *Quellenkritik* block for historians (who, when, for whom, why, reliability), close-reading annotations, quotes in original language with translation side by side, multilingual content (polytonic Greek, Hebrew, Arabic, Latin), index terms (*Register*).
- Citation presets: Chicago notes-bibliography and author-date, MLA 9, DIN ISO 690, Harvard; correct handling of *ebd.*/*ibid.* through the citation engine.
- Checks: quotes with page numbers, translations marked as own or cited, primary vs. secondary source balance per chapter (informational).

## Social sciences

- Templates: empirical article (APA), qualitative study, mixed methods, thesis, grant proposal.
- Tools: hypotheses, operationalisation table, interview/quote excerpts with anonymised codes, method decision log.
- Citation presets: APA 7, ASA, DGPs.
- Checks: hypotheses each linked to a result paragraph; quotes from participants marked as anonymised.

## Templates gallery summary

| Discipline | Templates for 1.0 (P0 in bold) |
|---|---|
| Law (DE) | **Hausarbeit (Gutachten)**, **Seminararbeit**, Dissertation, Aufsatz, Urteilsanmerkung, Kommentierung |
| Law (common law) | **IRAC memo**, law-review article, case note |
| Law (FR) | **Dissertation juridique**, commentaire d'arrêt |
| Natural sciences | **IMRaD article**, thesis chapter, grant proposal, lab report |
| Formal sciences | **Paper with theorems**, thesis |
| Humanities | **Essay**, **seminar paper**, monograph chapter, Exposé, review |
| Social sciences | **Empirical article**, qualitative study, thesis |
| Any | **Blank**, book, lecture notes, talk/slides outline |
