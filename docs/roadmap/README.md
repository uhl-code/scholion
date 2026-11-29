# Roadmap

Thirteen milestones lead from an empty repository to version 1.0. Each milestone ends with something the maintainer can try on a phone, a tablet and a laptop.

| MS | Name | Main features | Gate |
|---|---|---|---|
| [M00](M00-foundation.md) | Foundation and spikes | Monorepo, PWA shell, design tokens, i18n, storage, CI; CRDT/editor/segmentation/encryption spikes | Deployed empty app works offline; ADR-0003/0004/0012 confirmed |
| [M01](M01-sketch.md) | Sketch | First run, brief, outliner, block types, sections, parking lot, palette, autosave, archive, encrypted projects and lock | Usable, protectable thinking tool |
| [M02](M02-text.md) | Text | Prose editor, split view, formulate, footnotes, math, tables, figures, cross-refs, typography, focus | Usable drafting tool |
| [M03](M03-sources.md) | Sources | Library, lookups, imports, citing, CSL styles, excerpts, PDF reader, Zotero | Correct citations in three styles |
| [M04](M04-versions.md) | Versions | Sentence ledger, history, variants, snapshots, diff, experiments, provenance, comments | Sentence-level history proven by property tests |
| [M05](M05-thinking-tools.md) | Thinking tools | Debates, derivations, reconstructions, canvas, notes, glossary, red thread, checks, search | Sample projects fully expressible |
| [M06](M06-export-import.md) | Export and import | Word, LaTeX, PDF, Markdown, HTML, skeleton, presets, submission check, imports | Valid exports of all samples |
| [M07](M07-ai-interop.md) | AI interop | Context packs, change protocol, review, AGENTS.md, roles, disclosure | **Public beta (web)** |
| [M08](M08-desktop-mcp.md) | Desktop and MCP | Tauri app, folder projects, external edits, MCP server, Zotero BBT | **Desktop beta** |
| [M09](M09-sync-backup.md) | Sync and backup | Folder sync, backups, encrypted sync and key management, network log | Multi-device safe |
| [M10](M10-onboarding-packs.md) | Onboarding and packs | Tutorial, hints, examples, templates, discipline packs, focus and planning, help | Usability test passed |
| [M11](M11-mobile.md) | Mobile | Native shell spike and apps, share target, pen | Device tests passed |
| [M12](M12-hardening-release.md) | Hardening and 1.0 | Languages, RTL, accessibility audit, performance, security, legal, release | **1.0** |

## Working rules

1. **Start of a milestone:** run `/milestone-plan Mxx`. Claude reads the milestone file and the linked specs, refines the task list if needed (tasks small enough to finish and verify in one sitting), and asks the maintainer about open questions before coding.
2. **Each task:** `/next-task` — plan, implement with tests, verify (`/verify` runs automatically before commits), update `PROGRESS.md`, tick the checkbox here, commit with Conventional Commits referencing the task ID and feature IDs.
3. **UI tasks:** run `/ux-review` before marking done.
4. **Deviations** from specs are allowed when justified; record them as an ADR or a spec edit in the same commit.
5. **End of a milestone:** the demo script in the milestone file is run by the maintainer on real devices; findings become tasks; the gate is passed only when exit criteria hold.
6. Never start a later milestone's features early unless a task explicitly prepares them (architecture must stay ready, features stay in order).

## Release gates

- **Public beta (after M07):** usability test round 1 ([../ux/onboarding-and-help.md](../ux/onboarding-and-help.md#usability-test-protocol)), data-loss tests green, privacy policy published, name decision D-01 taken.
- **Desktop beta (after M08):** signed or clearly documented unsigned builds for Linux, Windows, macOS.
- **1.0 (after M12):** all P0 and P1 features, Tier-1 languages reviewed, WCAG audit passed, security review done, release checklist green.
