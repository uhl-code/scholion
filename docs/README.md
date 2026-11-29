# Documentation

Specifications for Scholion. They describe the intended product; code follows them, and deviations are recorded as spec edits or ADRs.

## Reading order for newcomers

1. [Vision](product/vision.md) — what and for whom
2. [Workflow model](product/workflow-model.md) — how scholars work with it
3. [UX principles and layout](ux/principles-and-layout.md) — what it looks like
4. [Architecture](tech/architecture.md) — how it is built
5. [Data model](tech/data-model.md) — what is stored
6. [Roadmap](roadmap/README.md) — in which order it is built

## Product

| Document | Content |
|---|---|
| [vision.md](product/vision.md) | Vision, problems, personas, principles, non-goals, success criteria |
| [research-foundations.md](product/research-foundations.md) | Research on writing and thinking, and the design consequences drawn from it |
| [workflow-model.md](product/workflow-model.md) | Phases from question to submission, core objects, user journeys, the first ten minutes |
| [feature-catalog.md](product/feature-catalog.md) | Every feature with ID, priority, milestone and acceptance criteria |
| [discipline-packs.md](product/discipline-packs.md) | Law, sciences, humanities, social sciences: templates, tools, citation and export presets |
| [glossary.md](product/glossary.md) | Domain terms in code, English, German and French |

## UX

| Document | Content |
|---|---|
| [principles-and-layout.md](ux/principles-and-layout.md) | UX principles, information architecture, breakpoints, views, states |
| [interaction.md](ux/interaction.md) | Keyboard, pickers, selection, touch, pen, undo, saving, focus |
| [design-system.md](ux/design-system.md) | Visual direction, colour with computed contrast, type, spacing, motion, icons, microcopy, craft checklist |
| [components.md](ux/components.md) | Specifications of every building block: sizes, states, behaviour |
| [reference/](ux/reference/README.md) | Reference screens: the intended look of the main screens on desktop, tablet and phone |
| [onboarding-and-help.md](ux/onboarding-and-help.md) | First run, tour, hints, examples, templates, help, usability tests |
| [accessibility.md](ux/accessibility.md) | WCAG 2.2 AA requirements and testing |

## Technology

| Document | Content |
|---|---|
| [architecture.md](tech/architecture.md) | Layers, repository layout, dependency rules, stack, threads, resilience |
| [data-model.md](tech/data-model.md) | IDs, CRDT layout, entities, invariants, commands |
| [vault-format.md](tech/vault-format.md) | Project folder format: Markdown/YAML mirror, external edits, AGENTS.md template |
| [editor.md](tech/editor.md) | Sketch and prose editors, schemas, input rules, paste, serialization |
| [versioning.md](tech/versioning.md) | Sentence ledger, variants, provenance, snapshots, experiments |
| [references.md](tech/references.md) | Sources, lookups, imports, citing, CSL, excerpts, legal norms |
| [thinking-tools.md](tech/thinking-tools.md) | Disputes, derivations, reconstructions, canvas, notes, glossary, checks |
| [export-import.md](tech/export-import.md) | Document model, Word, LaTeX, Typst/PDF, Markdown, HTML, imports |
| [ai-interop.md](tech/ai-interop.md) | Context packs, change protocol, review and merge, MCP server, safeguards |
| [storage-sync.md](tech/storage-sync.md) | Storage adapters, persistence, backups, archives, sync |
| [encryption.md](tech/encryption.md) | Encrypted projects, keys, file format, lock, protection in transit |
| [i18n.md](tech/i18n.md) | Languages, tiers, process, RTL, typography |
| [platforms-release.md](tech/platforms-release.md) | PWA, desktop, mobile, CI, releases, costs |
| [security-privacy-legal.md](tech/security-privacy-legal.md) | Threat model, CSP, privacy, legal checklist |
| [quality.md](tech/quality.md) | Tests, budgets, devices, definition of done |

## Decisions and plan

- [decisions/](decisions/README.md) — Architecture Decision Records and the maintainer's decisions D-01…D-08
- [roadmap/](roadmap/README.md) — milestones M00–M12 with tasks, demo scripts and exit criteria

## Sample projects

[../fixtures/samples/](../fixtures/samples/README.md) — three complete example projects (law, natural sciences, humanities) in the project folder format; used as tutorial content and test data.

## Licence

This documentation is licensed under CC BY 4.0 ([LICENSE.md](LICENSE.md)); the sample projects and template content under CC0 ([ADR-0013](decisions/0013-cc0-samples-and-templates.md)); everything else outside `docs/` under MPL-2.0 ([../LICENSE](../LICENSE)).
