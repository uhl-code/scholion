# Quality: tests, performance, definition of done

## Test levels

| Level | Tool | Scope | Location |
|---|---|---|---|
| Unit | Vitest | Pure logic in packages | `packages/*/src/**/*.test.ts` |
| Property | Vitest + fast-check | CRDT invariants, ledger, merge, segmentation, Markdown round trips, sync convergence | `packages/*/src/**/*.prop.test.ts` |
| Component | Vitest + Testing Library (happy-dom) | UI components and hooks | `packages/ui`, `apps/web/src/**` |
| Browser | Vitest browser mode with the Playwright provider (Chromium, Firefox, WebKit) | Code that needs real browser APIs: OPFS, workers, Web Locks, segmentation data of each engine | `packages/*/src/**/*.browser.test.ts(x)` |
| End-to-end | Playwright (Chromium, Firefox, WebKit; phone, tablet, desktop viewports) | User flows | `e2e/` |
| Accessibility | @axe-core/playwright + keyboard-only flows | Every view and dialog, `/dev/gallery` | `e2e/a11y/` |
| Visual regression | Playwright screenshots | `/dev/gallery` and key screens × light/dark/high contrast × LTR/RTL pseudo-locale | `e2e/visual/` |
| Export validation | LibreOffice headless, Tectonic, Typst CLI, Pandoc | Golden exports of the samples | `e2e/export/` (nightly) |
| Performance | Playwright + Chrome DevTools Protocol, Event Timing API | Budgets below | `e2e/perf/` (nightly) |

- Test names start with the feature ID: `test('SKZ-01 indents with Tab', …)`.
- Unit, property, component and browser tests are four projects of one Vitest configuration, `scripts/src/vitest/config.ts`. The file name alone chooses the project: `*.test.ts` unit (Node), `*.prop.test.ts` property (Node), `*.test.tsx` component (happy-dom), `*.browser.test.ts` or `*.browser.test.tsx` browser. Every package runs the configuration from its own folder: `test` runs unit and component tests, `test:prop` and `test:browser` exist only in packages that have such files. A test in `scripts/` fails when a file named like a test fits no project, or when its package has no script for its project, so that no test is silently left out. The setup files live in `packages/test-utils/src/vitest/`, next to a sample test for each of the property, component and browser projects.
- Property tests run with fast-check's defaults (100 runs, shrinking on); fast-check prints the seed and path of a failing run. `FC_NUM_RUNS` raises the runs (nightly runs), and `FC_SEED` replays a printed seed (`FC_SEED=… pnpm test:prop`); malformed values stop the run before any test starts.
- Coverage targets: `packages/core`, `vault`, `markdown`, `ai-interop` ≥ 90 % lines and branches; other packages ≥ 75 %; coverage is a signal, not a goal — property tests matter more.
- No live network in tests: lookups, AI answers and Zotero responses are recorded fixtures.

## Required property tests

1. Document invariants after random command sequences ([data-model.md](data-model.md#invariants-tested-with-property-tests)).
2. Sentence ledger invariants ([versioning.md](versioning.md#tests)).
3. Sync convergence with the multi-device simulator ([storage-sync.md](storage-sync.md#tests)).
4. Markdown mirror: `parse(generate(doc))` reproduces the document; generation is deterministic.
5. Three-way merge of change sets: applying accepted ops never touches non-targeted content; conflicts are detected when base ≠ current.
6. Segmentation: corpus accuracy thresholds per language.
7. Archive round trip: export → import yields an identical document.
8. Encryption: round trips at all segment boundaries; every tampering, swap, truncation, replay and wrong key is rejected; weakened Argon2id parameters and unauthenticated key changes are refused ([encryption.md](encryption.md#tests)).

## Core end-to-end scenarios

Each runs on phone, tablet and desktop viewports, offline, in en and de:

1. First run → question → five blocks → reload → everything there (APP-01, SKZ-06, VER-01).
2. Outline editing by keyboard and by touch; move a section with children; undo (SKZ-01, SKZ-05, APP-09).
3. Formulate a section; split view stays in sync (SKZ-10, TXT-02).
4. Footnote, inline and display math, table, figure with alt text (TXT-03…06).
5. Add source by DOI (recorded), cite with Rn., switch style, footnotes appear (SRC-02, SRC-06, SRC-07).
6. Edit a sentence five times, restore version 2, create and switch a variant (VER-03, VER-04).
7. Dispute with two positions, decision check, render to prose (DEB-01, DEB-02, DEB-04).
8. Export to Word, LaTeX, PDF, Markdown; files valid (EXP-02…05).
9. Copy an AI pack, paste a recorded answer, accept two changes, reject one; provenance shown (AI-02…04, VER-08).
10. Archive export and import on a "second device" profile (EXP-13).
11. Safari-tab notice on WebKit emulation (STO-04).
12. Encrypted project: set up with recovery key, write marker text everywhere, close, scan all stored bytes (no marker found), lock, auto-lock, unlock with passphrase and recovery key (ENC-01…ENC-04).

## Performance budgets

| Metric | Budget | How measured |
|---|---|---|
| Initial JavaScript (gzip), first-run page | ≤ 180 KB | `pnpm budgets:check` in `pnpm verify` and CI |
| JavaScript incl. sketch editor (gzip) | ≤ 300 KB | `pnpm budgets:check`, once the sketch editor exists (M01-06) |
| First keystroke possible, first visit, mid-range phone, 4G emulation | ≤ 1.5 s | Playwright with CPU 4× and network throttling |
| Open last project (100 pages) to editable, warm | ≤ 1.0 s | Playwright timing marks |
| Typing latency p95 (100,000-word project) | ≤ 16 ms | Event Timing API |
| Interaction to next paint (any interaction), p75 on the reference phone | ≤ 100 ms | Event Timing API in e2e |
| Cumulative layout shift (start, font load, save state changes) | 0 | Layout Instability API in e2e |
| Scrolling a 300-page text, frames over 16 ms | < 1 % | Performance trace |
| Structural command (move a section with 500 blocks) | ≤ 100 ms | Timing marks |
| Search across 300 pages | ≤ 100 ms | Worker timing |
| Sentence ledger commit (1,000-sentence section) | ≤ 5 ms | Benchmark |
| Word export, 100 pages | ≤ 5 s laptop | Benchmark |
| PDF via Typst, 100 pages | ≤ 10 s laptop | Benchmark |
| Memory with 300-page project open | ≤ 400 MB per tab | CDP heap snapshot |
| Unlock an encrypted project (Argon2id), reference phone | ≤ 1.5 s | Timing marks on the device |
| Encrypt one update file, reference phone | ≤ 2 ms | Benchmark |
| Open encrypted project (100 pages) to editable, warm | ≤ 1.2 s | Playwright timing marks |
| Lighthouse (performance / accessibility / best practices) | ≥ 95 / 100 / 100 | Lighthouse CI |

`pnpm budgets:check` reads the limit from this table and the chunks from the Vite manifest of the last production build (`apps/web/dist/.vite/manifest.json`): the first-run page's entry chunk and every chunk it imports statically, recursively; chunks loaded with `import()` and CSS do not count. Sizes are gzip at the default level, 1 KB = 1,000 bytes as Vite reports them.

Lighthouse 12 and later have no PWA category; installability is a separate Playwright test in Chromium that expects no errors from the DevTools Protocol's `Page.getInstallabilityErrors` ([ADR-0014](../decisions/0014-toolchain-baseline-2026-11.md)).

The **reference phone** is a Samsung Galaxy S21 FE with Chrome, the maintainer's test device (decided 2026-11-29). Its chip was a 2021 flagship and is about as fast as a 2026 mid-range phone; phone budgets are measured on it directly, without extra throttling. Tablet checks use the maintainer's iPad on iPadOS 27 (Safari 27).

A synthetic project generator (`packages/test-utils/src/generate.ts`) creates realistic projects of 10, 100 and 300 pages with sources, footnotes, formulas and history. Nightly runs compare against the stored baseline; a regression > 10 % fails the job.

## Data-integrity tests

- Kill-during-write simulation in the memory adapter; partial temp files; corrupted payloads; missing update files; duplicated files from sync tools.
- Load must always succeed with a report, never lose acknowledged edits (edits older than the persistence window).

## Devices

- Automated: Playwright engines and device emulation.
- Real devices need a secure context (HTTPS or `localhost`) for OPFS, the service worker, Web Locks and Web Crypto. Use the HTTPS preview deployment of each push; `pnpm dev --host` over plain HTTP is for layout checks only. When the app runs in an insecure context it says so plainly and keeps data in memory only, with export still available.
- Manual each milestone: an Android phone (Chrome), an iPad (Safari tab and installed web app), a Linux laptop (Chromium and Firefox), Windows (Edge or Firefox), macOS (Safari) when available, plus one screen-reader pass ([../ux/accessibility.md](../ux/accessibility.md#testing)).

### Browser engines

Vitest browser mode and Playwright (M00-13a) ask one function which engines to launch, `chooseEngines` in `packages/test-utils/src/engines.ts`:

- CI (`CI` set) runs Chromium, Firefox and WebKit.
- Locally, Playwright builds WebKit only for Ubuntu and Debian (and their derivatives), macOS and Windows. On other Linux distributions it is left out, and every run says so. Checked on 2026-11-29 on the maintainer's CachyOS laptop with Playwright 1.65.1: Chromium 159 and Firefox 159 run, WebKit fails because the Ubuntu libraries ICU 74, `libxml2.so.2` and libjxl 0.8 are missing. WebKit then runs in CI only (from M00-14), and real Safari is checked on the iPad.
- `SCHOLION_WEBKIT=1` tries WebKit anyway, `SCHOLION_WEBKIT=0` leaves it out.
- Playwright's browsers are installed once per Playwright version: `pnpm --filter @scholion/test-utils exec playwright install chromium firefox webkit` (CI adds `--with-deps`).

## Definition of done (every task)

1. Acceptance criteria of the feature IDs pass, with tests named after them.
2. `pnpm verify` is green: types, lint, dependency rules, licences, unit/property/browser tests, build, budgets, formatting.
3. Relevant e2e flows pass on phone, tablet and desktop viewports; keyboard-only path works; axe reports no violations.
4. All UI strings localized (en + de complete); pseudo-locale screenshots show no truncation; RTL-safe CSS.
5. No console errors or warnings; no new dependency without the justification line.
6. Offline still works; no new network request without opt-in and network-log entry.
7. Docs updated: spec deviations recorded as an ADR or spec edit; `PROGRESS.md` updated.
8. Changed screens pass the craft checklist ([design-system.md](../ux/design-system.md#craft-checklist)) and match their reference screens, in light and dark (skill `ux-review` for UI work).
