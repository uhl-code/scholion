---
name: adr
description: Record a decision as an Architecture Decision Record — a new choice with lasting consequences, a deviation from a spec, a superseded ADR, or the maintainer's answer to an open decision D-01…D-07. Use whenever implementation departs from the docs or such a choice is made.
argument-hint: "<short title>"
---

# ADR: $ARGUMENTS

1. Read `docs/decisions/README.md`, the related ADRs and the spec sections the decision touches.
2. Copy `docs/decisions/0000-template.md` to the next free number: `docs/decisions/NNNN-kebab-title.md`.
3. Fill it in, short and concrete:
   - **Status:** Proposed (needs a spike or the maintainer) or Accepted.
   - **Context:** the forces, with numbers where possible.
   - **Decision.**
   - **Alternatives:** each with the reason it lost.
   - **Consequences:** for users, data formats, migration, performance, licences, cost.
   - **Verification:** how we will know it works (test, measurement, demo).
4. Superseding an ADR: set the old one's status to "Superseded by NNNN" and change nothing else in it.
5. Update the table in `docs/decisions/README.md`. For a D-xx answer, also update the open-decisions table and the "Entscheidungen" section of `PROGRESS.md`.
6. Update every affected spec in the same commit and link the ADR, so the docs never contradict each other.
7. Run `node .claude/scripts/check-docs.mjs`, then commit: `docs(adr): NNNN <title>`.
8. Tell the maintainer in German, in one or two sentences, what was decided and what it means for users.
