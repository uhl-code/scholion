# Decisions

Architecture Decision Records (ADRs) document important choices: context, decision, alternatives, consequences. A decision marked **Proposed** must be confirmed by the spike named in it; **Open** decisions need the maintainer.

| ADR | Title | Status |
|---|---|---|
| [0001](0001-local-first-no-backend.md) | Local-first, no backend, no telemetry | Accepted |
| [0002](0002-web-stack.md) | Web stack: TypeScript, React, Vite, React Aria, Tailwind | Accepted (ESLint version: 0014) |
| [0003](0003-crdt-loro.md) | CRDT engine: Loro | Accepted (M00 spikes) |
| [0004](0004-editor-prosemirror.md) | Editor: ProseMirror via Tiptap, our own binding to Loro, outliner approach | Accepted (M00 spikes) |
| [0005](0005-platform-shells.md) | Platforms: PWA first, Tauri 2 desktop, mobile decided in M11 | Accepted (mobile shell: M11 spike) |
| [0006](0006-canonical-crdt-and-mirror.md) | CRDT as source of truth, Markdown/YAML mirror | Accepted |
| [0007](0007-export-engines.md) | Export: own document model, one citation engine, Typst WASM, optional Pandoc | Accepted |
| [0008](0008-ai-interop.md) | AI interop without paid integration | Accepted |
| [0009](0009-i18n-lingui.md) | Internationalisation with Lingui and PO catalogs | Accepted (version: 0014) |
| [0010](0010-license.md) | Licence: MPL-2.0 for code, CC BY 4.0 for documentation | Accepted (D-02) |
| [0011](0011-hosting-and-repository.md) | Hosting and repository: GitHub and Cloudflare | Accepted (D-03, D-04; hosting product: 0014) |
| [0012](0012-encryption.md) | Encryption at rest and in transit | Accepted (Argon2id build: hash-wasm) |
| [0013](0013-cc0-samples-and-templates.md) | CC0 for sample projects and templates (extends 0010) | Accepted (D-08) |
| [0014](0014-toolchain-baseline-2026-11.md) | Toolchain baseline of November 2026: TypeScript 6, ESLint 10, Lingui 6, Vite 8, Node 26, Workers static assets | Accepted (Lighthouse CI: 0016; Lingui's macros: 0017; service worker: 0018) |
| [0015](0015-visual-baselines-in-playwright-container.md) | Visual baselines render in Playwright's container | Accepted |
| [0016](0016-lighthouse-without-lighthouse-ci.md) | Lighthouse without Lighthouse CI; one provenance exception for chromium-bidi | Accepted |
| [0017](0017-lingui-native-macros.md) | Lingui's native macros, no Babel; pseudo-locales made in the app | Accepted |
| [0018](0018-own-service-worker.md) | A small service worker of our own instead of Workbox | Accepted |

## Maintainer decisions

D-01 to D-07 were taken with the maintainer on 2026-11-25, D-08 and D-09 on 2026-11-29, D-10 on 2026-12-05, D-11 to D-13 on 2026-12-17, D-14 on 2026-12-22, D-15 and D-16 on 2027-01-02.

| ID | Question | Decision |
|---|---|---|
| D-01 | Final product name | **Deferred** until before the public beta (task M07-13); "Scholion" stays the working title. A distinct name is preferred: "Scholia" (the plural of "scholion") is already used by an iPad reading-notebook app with highlights and a connection graph (2026) and by the Wikidata tool for scholarly profiles. Before choosing, check trademarks (DPMA, EUIPO), app stores and domains. |
| D-02 | Licence | **MPL-2.0** for code, **CC BY 4.0** for documentation ([ADR-0010](0010-license.md)). |
| D-03 | Repository host | **GitHub** with GitHub Actions ([ADR-0011](0011-hosting-and-repository.md)). |
| D-04 | Domain and static hosting | **Cloudflare**. A free subdomain for development and previews; the own domain right after D-01 and before the public beta, because browser storage is bound to the address ([ADR-0011](0011-hosting-and-repository.md)). |
| D-05 | Apple Developer Program | **Not for now.** iPad and iPhone use the PWA; macOS desktop builds ship unsigned with documented install steps. Re-evaluated in M11 after the device tests. |
| D-06 | Android distribution | **Google Play and F-Droid**, set up in M11. The native shell must therefore build from source with free-software dependencies only (F-Droid). Check then: Play requirements for new personal developer accounts, and Google's developer verification for apps outside Play (announced for September 2026; F-Droid opposes it). |
| D-07 | German form of address | **Impersonal phrasing** ("Projekt anlegen"); "du" only where direct address is unavoidable. |
| D-08 | Licence of sample projects and templates | **CC0 1.0**, so that users can build their own work on them without credit or conditions ([ADR-0013](0013-cc0-samples-and-templates.md)). |
| D-09 | Licences that development tools brought in | **BlueOak-1.0.0, CC0-1.0 and CC-BY-4.0 in development tools only**; in the app each needs a new decision, and `pnpm licenses:check` fails until then ([dependency policy](../tech/architecture.md#dependency-policy), M00-03c). |
| D-10 | "HTTPS only" while the app lives on `workers.dev` | **HSTS plus the `.dev` top-level domain**, which browsers know as HTTPS-only, until the own domain exists: `workers.dev` answers plain HTTP without a redirect, and a redirect would need Worker code. With the own domain, Cloudflare's "Always Use HTTPS" and a deployment test for the redirect ([encryption.md](../tech/encryption.md#in-transit-enc-09), M00-15c). |
| D-11 | Who merges pull requests | **The agent merges its own pull requests** once they are done and every check is green ("lege artis"), without asking; the conditions — own work only, up to date with `main`, all checks green, nothing unresolved, no open decision or repository setting touched — are in [.claude/rules/github.md](../../.claude/rules/github.md). Direct pushes to `main` still need the maintainer, Renovate excepted. |
| D-12 | Asking for permission | **The agent does not ask for permission** for routine work: commands, pushes to its own branches, pull requests and their merge under D-11. It still asks for choices that are the maintainer's: open decisions, anything that costs money or creates accounts. `.claude/settings.json` lists what runs without a prompt; Claude Code's auto mode refused a blanket allow, so the list grows rule by rule. |
| D-13 | Network of the cloud environment | **Unrestricted**, the maintainer's choice. The minimum the work needs is recorded in `CLAUDE.md` ("Cloud sessions"); the tests' network guards are unaffected. |
| D-14 | Manual screen-reader checks | **Not by the maintainer**, who declines to run screen readers (Orca, VoiceOver) on their devices for privacy reasons. The automated checks (roles, accessibility tree, axe-core, keyboard) stay as they are. Who does the manual checks that [accessibility.md](../ux/accessibility.md#testing) asks for before releases is open; until then their results count as missing, never as passed. |
| D-15 | What happens to texts written in the beta | **Kept from the end of M01 on:** every later version reads what was written from then on, and the archive is the backup. Until then the stored format may change without a migration, and the app says that it is a test version and not yet for anything important (M01-04, M01-28). |
| D-16 | Licences of word lists in the app | **CC0, CC BY and ODC-BY are allowed for word lists alone:** the lists for suggested passphrases (EFF large word list, dys2p `de-7776`) and the frequency lists that estimate how strong a passphrase is (`@zxcvbn-ts`). The app names each source in its licence notices ([dependency policy](../tech/architecture.md#dependency-policy), M01-22c). For everything else D-09 stands. |

## Writing an ADR

Copy [0000-template.md](0000-template.md), number it next, keep it short, link it from this table. Never rewrite an accepted ADR; supersede it with a new one.
