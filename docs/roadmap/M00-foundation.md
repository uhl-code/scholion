# M00 — Foundation and spikes

**Goal:** a deployed, tested, offline-capable empty app with the design system, i18n and storage foundations in place, and the two riskiest technology choices (CRDT, editor) confirmed by measurement.

**Feature IDs:** PLT-01, PLT-05 (web), I18N-04, I18N-05, A11Y-01 (infrastructure), STO-01, STO-02 (interfaces), ENC-01 (crypto core), ENC-09.

**Specs:** [architecture](../tech/architecture.md), [design system](../ux/design-system.md), [i18n](../tech/i18n.md), [storage](../tech/storage-sync.md), [quality](../tech/quality.md), ADR-0002…0005, ADR-0009.

## Tasks

- [ ] **M00-01 Decisions and licence.** The maintainer decided D-02 to D-07 on 2026-11-25 ([decisions](../decisions/README.md)); D-01 (name) follows in M07-13. Add the unmodified MPL-2.0 text from mozilla.org as `LICENSE`, a CC BY 4.0 notice for `docs/`, and `"license": "MPL-2.0"` in every `package.json` (ADR-0010). *Done when:* licence files present and the licence check accepts the workspace.
- [ ] **M00-02 Toolchain check.** Verify current stable versions and licences of every stack item in [architecture.md](../tech/architecture.md#technology-stack) (Node LTS, pnpm, React, Vite, Tiptap, Loro, loro-prosemirror, Lingui, React Aria, Tailwind, Tauri 2.x, Playwright, Vitest); note results in `PROGRESS.md`. *Done when:* versions pinned in the plan.
- [ ] **M00-03 Monorepo scaffold.** pnpm workspaces, Turborepo, shared `tsconfig` (strict, `noUncheckedIndexedAccess`), ESLint flat config (typescript-eslint, react-hooks, jsx-a11y, lingui), Prettier, EditorConfig, dependency-cruiser rules from [architecture.md](../tech/architecture.md#dependency-rules-enforced-with-dependency-cruiser-in-ci); packages and apps from the repository layout with an `index.ts` and one smoke test each. *Done when:* `pnpm verify` passes on the empty structure.
- [ ] **M00-04 Scripts.** `dev`, `build`, `test`, `test:prop`, `e2e`, `lint`, `typecheck`, `verify` (everything), `verify:fast` (typecheck + lint + unit tests of affected packages, < 60 s), `i18n:extract`, `i18n:compile`. *Done when:* documented in `AGENTS.md` (Commands) and working.
- [ ] **M00-05 Web app shell.** Vite + React 19 + TanStack Router + React Aria Components + Tailwind 4; tokens from [design-system.md](../ux/design-system.md) kept in `packages/ui/tokens.json` and generated into `packages/ui/src/tokens.css` (light, dark, high contrast, reading room) — the same values as the [reference screens](../ux/reference/index.html); self-hosted, subset fonts (Atkinson Hyperlegible Next, Source Serif 4, IBM Plex Mono); app frame with responsive regions per [principles-and-layout.md](../ux/principles-and-layout.md#breakpoints-and-layouts). *Done when:* the shell renders on 320 px to 2560 px without horizontal scroll, themes switch with the system, and a screenshot of the empty shell matches the reference first-run screen in hierarchy, spacing and tone.
- [ ] **M00-06 Dev gallery.** `/dev/gallery` (development builds only) renders the first components (Button, IconButton, TextField, Menu, Dialog, Toast, SegmentedControl) to [components.md](../ux/components.md) in all states, themes and LTR/RTL. *Done when:* Playwright screenshot test covers it.
- [ ] **M00-07 PWA.** Manifest, icons (placeholder mark), service worker with offline app shell, update prompt (never auto-reload). *Done when:* installed app starts offline in Chromium and WebKit tests; Lighthouse PWA checks pass.
- [ ] **M00-08 i18n.** Lingui with en (source) and de; pseudo-locales `en-XA` and `ar-XB` in dev/test; locale detection and switcher; lint rule against unlocalized strings. *Done when:* switching to de, en-XA, ar-XB works and an e2e screenshot per pseudo-locale exists.
- [ ] **M00-09 Storage foundation.** `VaultFS` interface; `memory` adapter with fault injection; `opfs` adapter in a storage worker (sync access handles, atomic writes, checksums); persistence request and estimate in a temporary data-safety panel; Web Locks single-writer helper; the file header carries the encryption suite field from the start (suite 0 = plain). *Done when:* adapter contract tests pass for memory and OPFS (Chromium, Firefox, WebKit).
- [ ] **M00-09a Spike and core: encryption (ADR-0012).** `packages/crypto` per [encryption.md](../tech/encryption.md): suite-1 envelope (STREAM, per-file HKDF keys, key commitment, associated data), key hierarchy with passphrase and recovery-key wrapping, non-extractable keys; compare maintained Argon2id WASM builds (licence, maintenance, speed, memory on phones) and pick one; known-answer tests; Python reference decryptor in CI. *Done when:* the verification criteria of ADR-0012 hold on the maintainer's phone and iPad, and the choice is recorded in the ADR.
- [ ] **M00-10 Spike: CRDT (ADR-0003).** Throwaway prototype in `spikes/crdt/` measuring every criterion in ADR-0003 with Loro (and Yjs as baseline where cheap). Update ADR-0003 status to Accepted or write a superseding ADR. *Done when:* ADR updated with numbers.
- [ ] **M00-11 Spike: editor (ADR-0004).** Prototype in `spikes/editor/`: sketch outliner (try `prosemirror-flat-list`) and prose editor bound through `loro-prosemirror`, with citation, footnote and inline-math nodes; IME and mobile checks. Update ADR-0004. *Done when:* ADR updated with measurements and screenshots.
- [ ] **M00-12 Spike: segmentation.** `Intl.Segmenter` + post-processing for de/en/fr against an initial corpus of 100 sentences per language in `fixtures/segmentation/`. *Done when:* accuracy report in `PROGRESS.md`; approach confirmed or adjusted in [versioning.md](../tech/versioning.md).
- [ ] **M00-13 Test infrastructure.** Vitest (unit, property with fast-check, component with happy-dom), Playwright projects (Chromium, Firefox, WebKit × phone, tablet, desktop), axe helper, visual snapshot helper, performance helper (Event Timing). *Done when:* sample tests of each kind run in CI.
- [ ] **M00-14 CI.** GitHub Actions pipeline (D-03) per [platforms-release.md](../tech/platforms-release.md#continuous-integration): install, lint, typecheck, dependency rules, tests, build, bundle budget, licence check, e2e, preview deploy. Actions pinned by SHA; Renovate config. *Done when:* a PR shows all checks green and a preview URL.
- [ ] **M00-15 Hosting.** Static deployment on Cloudflare (D-04), free subdomain, beta channel, with headers from [security-privacy-legal.md](../tech/security-privacy-legal.md#headers-and-content-security-policy) in report-only mode for Trusted Types; HSTS; decide cross-origin isolation need; check with Cloudflare Radar that current browsers negotiate post-quantum key exchange (ENC-09). *Done when:* the beta URL scores Lighthouse ≥ 95/100/100, passes a header check and shows hybrid post-quantum TLS in Chromium and Firefox.
- [ ] **M00-16 Wrap-up.** Remove or archive spikes, update ADRs, `PROGRESS.md`, and the M01 task list if the spikes changed assumptions.

## Demo script (maintainer)

1. Open the beta URL on the Android phone, the iPad (Safari) and the laptop. The empty app shell appears quickly and adapts to each screen.
2. Install it (Android: install prompt; iPad: Share → Add to Home Screen). Turn on flight mode; the installed app still opens.
3. Switch the system to dark mode; the app follows. Switch the app language to German and to the pseudo-locales.
4. Read the spike results in the ADRs and `PROGRESS.md`.

## Exit criteria

- CI green; preview and beta deployments working; offline start verified on real devices.
- ADR-0003 and ADR-0004 accepted (or superseded) with measurements.
- Budgets in place and enforced.
