# ADR-0013: CC0 for sample projects and templates

- **Status:** Accepted (decision D-08 by the maintainer)
- **Date:** 2026-11-29
- **Related:** [ADR-0010](0010-license.md), HELP-04, M10-03, [onboarding-and-help.md](../ux/onboarding-and-help.md#example-projects), [discipline-packs.md](../product/discipline-packs.md#templates-gallery-summary), [../../fixtures/samples/](../../fixtures/samples/README.md)

## Context

ADR-0010 licenses the code under MPL-2.0 and `docs/` under CC BY 4.0, but says nothing about the content users build their own work on: the three sample projects in `fixtures/samples/` open in the app as editable copies (HELP-04), and templates fill a new project with an outline, prompts and example text. Under MPL-2.0, someone who edits a sample and passes the folder on would distribute "Modifications" that must stay open; under CC BY 4.0, a student who starts a term paper from a template would have to credit Scholion in the submitted work. Neither fits content meant to become the user's own text. The same sample content also appears in the reference screens in `docs/`.

## Decision

- **CC0 1.0 (public domain dedication)** for the sample projects (`fixtures/samples/`) and for the user-facing content of templates and example projects shipped in the app: outlines, section headings, prompts and example text that the app copies into a user's project.
- Code, schemas and other discipline-pack data (numbering schemes, check rules, abbreviation lists) stay MPL-2.0; documentation stays CC BY 4.0 (ADR-0010).
- Third-party material inside the samples keeps its own status: quotations from published works are quotations, not ours to license; statutes and court decisions are public domain in Germany (§ 5 UrhG).
- Each CC0 folder carries a `LICENSE.md` with the CC0 notice, so the licence boundary is visible in the repository and on the app's licences page (M12-07).

## Also recorded (implementation of ADR-0010 in M00-01)

- `LICENSE` holds the unmodified MPL-2.0 text; the Exhibit A notice therefore sits in `README.md` (Exhibit A allows any place where recipients would look for it). `.gitattributes` keeps `LICENSE` byte-identical on every checkout.
- The `"license": "MPL-2.0"` field in every `package.json` arrives with the first `package.json` files in M00-03, not in M00-01 as ADR-0010 states; the licence check follows in M00-03a.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| MPL-2.0 like the code | One licence for the repository | File-level copyleft on prose and outlines users turn into their own work; confusing for non-programmers |
| CC BY 4.0 like the docs | Credit for the project | Users would have to credit Scholion in theses and articles built from a template |
| No statement | Nothing to do | Unclear rights; by default "all rights reserved", which forbids what the app invites users to do |

## Consequences

- Users may start from a sample or template and use, change and publish the result without credit or conditions.
- The app never needs to add licence notices to a user's copy of a sample or template.
- Contributed samples and templates must be the contributor's own content or public domain, offered under CC0; the contribution guidelines say so when contributions open.
- The reference screens in `docs/` may keep showing sample content under CC BY 4.0, because CC0 content may be reused under any licence.
- The licences page (M12-07) names the CC0 folders.

## Verification

- `fixtures/samples/LICENSE.md` exists and `check-docs` passes.
- When template content gets its own folder (M10), that folder carries the same notice; the spec-guardian review of that task checks it.
