# M05 — Thinking tools

**Goal:** disputes, derivations, argument reconstructions, canvas, notes, glossary, red thread and checks make reasoning explicit and connected.

**Feature IDs:** DEB-01…04, DRV-01…02, ARG-01, CAN-01…03, NOTE-01, TERM-01…02, RF-01, TXT-19, CHK-01, APP-05, APP-15, SRC-11, SRC-14, SKZ-03 (links, tags).

**Specs:** [thinking-tools.md](../tech/thinking-tools.md).

## Tasks

- [ ] **M05-01 Notes.** Notes view and editor, `[[` links to notes/sections/objects, backlinks in the index worker, tags, note kinds; drag note into outline/sketch.
- [ ] **M05-02 Debate editor.** Model, structured editor, argument kinds per pack, citations in proponents and arguments, rebuttals.
- [ ] **M05-03 Decision check.** Normalization and suggestion logic with override; explanations localized.
- [ ] **M05-04 Debate views.** Table view; argument map (ELK layout on the canvas engine) with SVG export.
- [ ] **M05-05 Debate to prose.** Skeleton and draft renderers for Gutachtenstil, IRAC/CREAC, scientific discussion, plan juridique; origin `template`.
- [ ] **M05-06 Derivation editor.** Steps, justifications, references with autocomplete, numbering, completeness; modes and templates (math, interpretation, deduction, free).
- [ ] **M05-07 Argument reconstruction.** Standard-form editor with objections and self-check.
- [ ] **M05-08 Embeds.** Sketch embed items for debates, derivations, reconstructions, boards; read-only summaries with "Open".
- [ ] **M05-09 Canvas.** Boards with cards (text, references, groups, file), edges with kinds and labels, pan/zoom, alignment, list alternative and spatial keyboard navigation; 500 cards at 60 fps.
- [ ] **M05-10 Ink.** perfect-freehand strokes with pressure/tilt; pen vs. finger behaviour.
- [ ] **M05-11 Cluster to outline.** Selected cards → new section per thinking-tools.md.
- [ ] **M05-12 Glossary.** Terms, `termRef`, first-use expansion in previews, consistency and undefined-abbreviation detection.
- [ ] **M05-13 Red thread and reverse outline.** Views per spec.
- [ ] **M05-14 Checks engine.** Rule interface, incremental execution in the index worker, panel with go-to and quick fixes, muting; all rules in the table with positive and negative fixtures.
- [ ] **M05-15 Search.** Global search with filters and history search; < 100 ms on 300 pages.
- [ ] **M05-16 Legal norms.** Recognizer, registry (federal DE, EU), link decoration, norm index data.
- [ ] **M05-17 Source usage.** Where cited, uncited sources, sections without sources.
- [ ] **M05-17a Peek previews (APP-15).** Peek cards for citations, cross-references, links, terms and footnotes per [components.md](../ux/components.md#peek-card); "Open beside" into split view.
- [ ] **M05-18 Mirror and tests.** YAML/Canvas/notes mirror files; scenario 7; sample projects (fixtures) fully loaded and rendered.

## Demo script

1. Build the dispute from the law sample from scratch: positions, arguments with kinds, decision check, own view; render it to Gutachtenstil prose.
2. Build the escape-velocity derivation with justifications; export preview shows aligned equations.
3. Arrange 20 cards on a board on the iPad with the pen; cluster six into a new section.
4. Open the checks panel on the law sample; fix two findings via quick fixes.

## Exit criteria

- All three sample projects representable without loss; checks false-positive rate < 5 % on samples; canvas budget met.
