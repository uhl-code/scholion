# Quality: tests, performance, definition of done

## Test levels

| Level | Tool | Scope | Location |
|---|---|---|---|
| Unit | Vitest | Pure logic in packages | `packages/*/src/**/*.test.ts` |
| Property | Vitest + fast-check | CRDT invariants, ledger, merge, segmentation, Markdown round trips, sync convergence | `packages/*/src/**/*.prop.test.ts` |
| Component | Vitest + Testing Library (happy-dom) | UI components and hooks | `packages/ui`, `apps/web/src/**` |
| Browser | Vitest browser mode with the Playwright provider (Chromium, Firefox, WebKit) | Code that needs real browser APIs: OPFS, workers, Web Locks, segmentation data of each engine | `packages/*/src/**/*.browser.test.ts(x)` |
| End-to-end | Playwright (Chromium, Firefox, WebKit; phone, tablet, desktop viewports) | User flows | `e2e/**/*.spec.ts` |
| Accessibility | @axe-core/playwright + keyboard-only flows | Every view and dialog, `/dev/gallery` | `e2e/a11y/` |
| Visual regression | Playwright screenshots | `/dev/gallery` and key screens × light/dark/high contrast × LTR/RTL pseudo-locale | `e2e/visual/` |
| Export validation | LibreOffice headless, Tectonic, Typst CLI, Pandoc | Golden exports of the samples | `e2e/export/` (nightly) |
| Performance | Playwright + Chrome DevTools Protocol, Event Timing API | Budgets below | `e2e/perf/` (nightly) |

- Test names start with the feature ID: `test('SKZ-01 indents with Tab', …)`.
- Unit, property, component and browser tests are four projects of one Vitest configuration, `scripts/src/vitest/config.ts`. The file name alone chooses the project: `*.test.ts` unit (Node), `*.prop.test.ts` property (Node), `*.test.tsx` component (happy-dom), `*.browser.test.ts` or `*.browser.test.tsx` browser. Every package runs the configuration from its own folder: `test` runs unit and component tests, `test:prop` and `test:browser` exist only in packages that have such files. A test in `scripts/` fails when a file named like a test fits no project, or when its package has no script for its project, so that no test is silently left out. The setup files live in `packages/test-utils/src/vitest/`, next to a sample test for each of the property, component and browser projects. `test-utils` holds only domain-free helpers; generators and simulators that build a package's values live in that package's `src/testing/` ([architecture.md](architecture.md#workspace-conventions)).
- Property tests run with fast-check's defaults (100 runs, shrinking on); fast-check prints the seed and path of a failing run. `FC_NUM_RUNS` raises the runs (nightly runs), and `FC_SEED` replays a printed seed (`FC_SEED=… pnpm test:prop`); malformed values stop the run before any test starts.
- Coverage targets: `packages/core`, `vault`, `markdown`, `ai-interop` ≥ 90 % lines and branches; other packages ≥ 75 %; coverage is a signal, not a goal — property tests matter more.
- No live network in tests: lookups, AI answers, Zotero responses and sync providers are recorded fixtures, and guards enforce it ([No live network](#no-live-network)).

## No live network

A test that sends a request to anything but loopback fails, even when the test or the code under test catches the error. Each runner has a guard of its own, all in `packages/test-utils/src/network/` (`@scholion/test-utils/network`):

- **Loopback** is decided from the spelling alone, never by asking a resolver (`isLoopbackHost`): `localhost` in any case (not `localhost.` or a subdomain, which a resolver would answer), an IPv4 address in `127.0.0.0/8`, and `::1`, also written out, in brackets or IPv4-mapped. Shorthand forms such as `127.1` and addresses with a zone (`::1%lo`) are not loopback. Browsers behind the trap proxy bypass it only for `localhost`, `127.0.0.1` and `[::1]` ([End-to-end tests](#end-to-end-tests)), so local test servers listen on `127.0.0.1`.
- **Node** — unit, property and component tests (happy-dom runs in Node) and the Node process of Playwright specs: `guardNodeNetwork()` wraps `net.Socket.prototype.connect` once per process (or worker thread) and reads its arguments as Node does. Every TCP and TLS client in Node connects through it — `fetch` and `WebSocket`, `http`, `https`, `http2`, `tls`, `net` — so a connection to anything else is never opened: the socket fails with the error code `ERR_NETWORK_GUARD`, as a refused connection would, before any name is looked up. `localhost` is the one name that passes, and only to what it resolves to: every address that `dns.lookup` or a lookup function of the caller's (Playwright passes one) yields must be loopback too, or the socket is stopped before Node connects (`Node TCP localhost:80 (resolved to 192.0.2.1)`). A bracketed host such as `[::1]` is not loopback here, because Node hands it to the resolver as written. Unix sockets pass; on Windows only pipes on this machine (`\\.\pipe\…`, `\\?\pipe\…`) do, because `\\server\pipe\…` opens one on another machine. The guard refuses to start when Node would send requests through a proxy from the environment (`NODE_USE_ENV_PROXY`, `--use-env-proxy`), since it would then see only the proxy.
- **Reporting in Vitest:** a setup file comes first in every project — `packages/test-utils/src/vitest/network-setup.ts` in `unit`, `prop` and `component`, `network-browser-setup.ts` in `browser` — and the configuration pins `sequence.hooks: 'stack'`, so that its after-hooks run last and see what the test's own hooks did. Both report the same way (`network-reporting.ts`): after each test they fail the test with a list of what was stopped (`Node TCP 192.0.2.1:80`, `Node TLS example.com:443`, `GET http://192.0.2.1/data.json`, `CONNECT 192.0.2.1:443`). After a file's last test they fail the file with what was stopped while the file was imported, in `beforeAll` or `afterAll`, between tests, or in a test marked to fail (`it.fails`), which would otherwise count the guard's error as its expected failure.
- **Vitest's main process:** the shared configuration installs the Node guard as soon as Vitest loads it, so plugins, `globalSetup` files and browser commands are guarded too. No test can be failed for what it stops there; a plugin (`failRunOnLateRequests`, `network/after-run.ts`) fails the run instead once Vitest closes (`error during close`, exit code 1), and does the same for what the browsers' traps receive after the last test of their engine.
- **happy-dom** sends a synchronous `XMLHttpRequest` from a child process, where the Node guard cannot see it; in the component project the setup file therefore adds a fetch interceptor to happy-dom's window (`guardHappyDomSyncRequests`) that refuses synchronous requests to anything but loopback, `data:`, `blob:` and local `file:` URLs before the child process starts (`happy-dom sync GET http://192.0.2.1/sync.json`). Its asynchronous requests go through the Node guard.
- **Playwright:** `e2e/playwright.config.ts` installs the Node guard, so it is active in the runner and in every worker before any spec or helper is imported; `e2e/support/test.ts` reports what a worker stopped together with the trap's findings, after each test, and when the worker ends for requests outside tests and in tests marked to fail (`test.fail()`).
- **Browsers of the end-to-end tests:** the trap proxy, `startNetworkTrap()` ([End-to-end tests](#end-to-end-tests)).
- **Vitest browser mode:** each engine of the `browser` project gets a trap of its own (`startBrowserNetworkGuard`, `network/browser-guard.ts`), named in the launch options of its instance with the same loopback bypass as in the end-to-end tests, so a page, its workers and its WebSockets reach only loopback. The traps start when Vitest loads the configuration, because Vitest launches browsers before any setup file or plugin hook runs; they never keep a process alive, so runs without browser tests end as usual. Vitest loads the configuration more than once in a process (again for the browser project), so the guard is one per process, kept on the global object until it is closed, as the Node guard is; otherwise the check after the run would close traps no browser used. The browser setup file asks the trap of its engine through browser commands (`networkGuardBeginTest`, `networkGuardEndTest`, `networkGuardTakeOutsideTests`), which run in Vitest's main process. A trap cannot tell which page sent a request, so each instance sets `fileParallelism: false`: the browser test files of one engine run one after another, and a test that starts while a page of another session of the same engine is inside a test fails, instead of blaming the wrong test. Each instance also runs in a persistent context with a fresh profile folder per run (`scripts/src/vitest/profiles.ts`; under the package's `node_modules/.cache/vitest-browser/`, removed when Vitest ends): WebKit offers the origin private file system only there, as Safari refuses it in private windows, and Playwright's contexts are private otherwise (seen in CI, M00-14). Vitest uses a persistent context only while an engine's files run one after another, and all of them share it, so a browser test removes what it stores. The trap stops a WebSocket either way: Chromium and Firefox tunnel it through the proxy (`CONNECT`), WebKit sends its upgrade request to the proxy as it is.
- **Self-test:** `packages/test-utils/src/network/guards.test.ts` (Node runners) and `browser-mode-guard.test.ts` (browser mode, in every engine that runs here) run the fixture files in `network/fixtures/` in a nested Vitest with the shared configuration and its setup files (`vitest/fixture-run.ts`). `SCHOLION_VITEST_FIXTURES=1` makes each project take the files named like its tests with `.fixture.` for `.test.` (`*.fixture.ts`, `*.prop.fixture.ts`, `*.fixture.tsx`, `*.browser.fixture.ts(x)`); only self-tests set it. A reporter of their own (`vitest/fixture-reporter.ts`) lists each file and test by project with its error messages; Vitest's JSON reporter names no project and reports an error by its stack, which in Firefox leaves the message out. Both are unit tests, so `pnpm test` in `packages/test-utils` launches the browsers too (a few seconds). The self-tests check that the loopback test of each runner passed (synchronous `data:` requests in happy-dom included), that every remote request — a `fetch` the test catches, a request sent and forgotten, a raw connection to an IPv6 address, a request in the test's own `afterEach`, requests inside a property, happy-dom's `fetch` and its asynchronous and synchronous `XMLHttpRequest`; in the browsers a `fetch` the test catches, an HTTPS `fetch`, a `fetch` from a module worker and a WebSocket — failed its test, and only because of the guard, and that requests at import, in `beforeAll`, in `afterAll` and in a test marked to fail failed their file. Loopback in the browsers includes Vitest's own server and `data:` and `blob:` URLs. A global setup that only fixture runs load (`fixtures/main-process-setup.ts`) sends a request from Vitest's main process, and the run must fail with it when Vitest closes; a test in `scripts/src/vitest/` sends a request through a trap of the real configuration after the last test and checks that the run fails. Nested runs (`packages/test-utils/src/nested-run.ts`) inherit only the environment variables they need, so that a variable set for the outer run cannot redirect them, and are killed when they outlive their time limit. The end-to-end project `guards` does the same for specs, `localhost` requests through Playwright and from the spec's own Node code included.
- **Limits:** the guards catch mistakes, not deliberate evasion — code that restores `Socket.prototype.connect` or uses Node's internal bindings gets past them, and code in a browser test that calls the guard's commands itself can empty its engine's log. The Node guard sees TCP and TLS connections of its own process or worker thread; it does not see UDP (`dgram`), DNS queries (a test's own, or a library's before it connects), child processes or worker threads a test starts (happy-dom's synchronous requests aside), native addons, or Vitest's main process before it has loaded the configuration (Vitest's own start and the modules the configuration imports). A proxy or a forwarding service on loopback — an undici `ProxyAgent` pointed at one, a Unix socket of the Docker daemon or an SSH agent — forwards whatever it is asked, and the guard sees only the hop to it; tests must not use them. Requests made after a file's last `afterAll`, or in a file whose tests are all skipped, are stopped but not reported. With `it.concurrent`, a request is reported by whichever test of the file ends next. Any loopback port passes, as in the browsers. In browser mode a page's request reaches the trap a moment after the page sent it: one the test does not wait for (a beacon, a `fetch` left running) can arrive after the test ended and then fails the file, the next file of that engine or the run — or, arriving during the next test, that test; and traffic that bypasses an HTTP proxy (prefetched DNS lookups, WebRTC over UDP, WebTransport) is not seen, as in the end-to-end tests.

## End-to-end tests

- `pnpm e2e` builds the web app (from Turborepo's cache when nothing changed) and runs Playwright from the workspace package `e2e/` against the production build, which `vite preview` serves on `127.0.0.1:4390` — a port of its own, and never a server that is already running — with the headers of the deployment, so a violation of the content security policy fails a test through the console guard ([security-privacy-legal.md](security-privacy-legal.md#headers-and-content-security-policy)). Trusted Types only report until M12: Firefox and WebKit log their reports as errors, which fail the test; Chromium logs them as info, which the guard does not count. `e2e/headers.spec.ts` proves per engine that the policy arrives and is enforced. Arguments pass through: `pnpm e2e --project chromium-phone`, `pnpm e2e --grep M00-13a`. Playwright's cache of compiled specs stays in `e2e/node_modules/.cache/` instead of its default, a folder in `/tmp` that other users of the machine could create first.
- Projects are named `<engine>-<form factor>`, for every engine that runs here ([Browser engines](#browser-engines)): `chromium-phone` … `webkit-desktop`, nine in CI. One size per form factor in every engine, inside the breakpoints of [principles-and-layout.md](../ux/principles-and-layout.md#breakpoints-and-layouts):

  | Form factor | Viewport | Scale | Touch | User agent and mobile emulation |
  |---|---|---|---|---|
  | phone | 360 × 780 | 3 | yes | Chromium as a Samsung Galaxy, WebKit as an iPhone |
  | tablet | 820 × 1180 | 2 | yes | Chromium as a Galaxy Tab, WebKit as an iPad |
  | desktop | 1280 × 800 | 1 | no | each engine's desktop browser |

  Playwright's Firefox has no mobile emulation, so its phone and tablet projects are desktop Firefox in that window with touch. Tests run in `en-US` and UTC unless a test sets otherwise; traces and screenshots of failed tests stay in `e2e/test-results/`.
- Playwright files end in `.spec.ts`; `*.test.ts` files in `e2e/` are Vitest tests of the helpers themselves. Accessibility checks live in `e2e/a11y/`, visual and performance tests in `e2e/visual/` and `e2e/perf/`.
- Specs in `e2e/visual/` and `e2e/perf/` run in projects of their own, not on every device: the nine visual projects `visual-chromium-phone` … `visual-webkit-desktop` ([Visual tests](#visual-tests)) and `perf` ([Performance tests](#performance-tests)). The visual projects depend on the setup project `browser-server` and its teardown, so a run that selects one of them (`pnpm e2e --project 'visual-*'`) starts and stops their container, and any other run does not.
- Every spec imports `test` and `expect` from `e2e/support/test.ts`. A lint rule lets only that file import Playwright's own `test` or its bare `chromium`, `firefox`, `webkit` and `request` objects, which would start browsers or request contexts without the guards; `expect`, `devices` and types may come from `@playwright/test`. Two guards fail a test after it ran, with a list of what they saw ([No live network](#no-live-network) for all runners):
  - **Console guard:** `console.error`, `console.warn`, a failed `console.assert`, an uncaught error or an unhandled rejection in any page or worker of the context (definition of done, point 5).
  - **Network guard:** each test worker starts a trap — an HTTP proxy on loopback that refuses every request (502, or 403 for a `CONNECT` tunnel) and notes it — and launches its browser with that proxy; only `localhost`, `127.0.0.1` and `[::1]` bypass it. Playwright's `request` fixture gets the same proxy. Whatever reaches the trap during a test fails that test, even when the page caught the error; whatever arrives between tests (a beacon sent while a page closes) fails the run when the worker ends. A proxy sees what Playwright's routes miss: redirect hops, dedicated and shared workers, service workers, beacons, contexts a test opens with `browser.newContext()`, and requests Playwright sends for a test (`page.request`, `route.fetch()`). Routes would also switch off the HTTP cache, which offline and performance tests need. Recorded responses stay possible: a test fulfils a remote URL with `page.route(…).fulfill(…)`, which never reaches the network — but a recorded redirect to a remote URL is followed, so the recording covers every hop (WebKit refuses to fulfil a request with a redirect at all, seen in CI in M00-14).
  - Use `127.0.0.1` or `localhost` for local servers in tests; another loopback address such as `127.0.0.2` goes into the trap.
  - Limits: traffic that bypasses an HTTP proxy is not seen — DNS lookups for prefetching (`dns-prefetch`, `preconnect`, hovered links), WebRTC over UDP (STUN) and WebTransport (QUIC); the WebRTC sync of M09 needs a guard of its own. Node code in a spec (a plain `fetch`, an npm client) bypasses the proxy; the Node guard stops it in the worker, and the network guard reports it with the trap's findings ([No live network](#no-live-network)). Any loopback port passes, so a test could reach a local service such as an AI endpoint; tests must not.
- The project `guards` tests the guards themselves: it runs the fixture tests in `e2e/guards/fixtures/` in a nested Playwright in every engine that runs here, with only the environment variables it needs, and checks from the JSON report that the loopback test passed (pages, `data:` and `blob:` URLs, the `request` fixture, a `fetch` from the spec's own Node code) and that each other test failed, and only because of a guard (WebKit words an unhandled rejection as `Unhandled Promise Rejection: …`): a console error, a console warning, an uncaught error, an unhandled rejection, a `fetch` the page catches, a recorded redirect to a remote URL (in WebKit, which refuses to fulfil a redirect, the fixture must fail on that refusal and on no guard), a WebSocket from a worker, a request through the `request` fixture, a `fetch` from the spec's own Node code, and a request from a context the test opened itself.
- `expectNoAxeViolations(page)` (`e2e/support/axe.ts`) runs axe-core with the rules tagged WCAG 2.0, 2.1 and 2.2 level A and AA plus axe's best practices, and lists each violation with its rule, impact and elements.
- `pnpm verify` does not run the end-to-end tests; the `/verify` skill runs those relevant to a change, and CI runs all of them: every pull request runs every project except `perf` — one job per engine, one for the guards, one for the visual projects — and `perf` runs nightly ([platforms-release.md](platforms-release.md#continuous-integration)).

## Visual tests

- Screens are compared only where their baselines were made: in Playwright's container image for the installed Playwright version, pinned by digest, on the laptop and in CI alike ([ADR-0015](../decisions/0015-visual-baselines-in-playwright-container.md)). Only the browsers run there (`playwright run-server`); the runner, the guards and `vite preview` stay on the host and meet the browsers on `127.0.0.1`. Docker must be running. The image is fetched by a command of its own, never by a test run: `pnpm --filter @scholion/e2e exec node support/browser-server.ts pull` — on the laptop once per Playwright version, in CI by digest in every visual run (under a minute, so it is not cached; [ADR-0015](../decisions/0015-visual-baselines-in-playwright-container.md#verification)). The guards hold there as on the host: `e2e/visual/network.spec.ts` proves in every visual project that the trap stops an HTTP request and an HTTPS tunnel from the container's browsers, and the configuration refuses to load when Playwright's `PW_TEST_CONNECT_*` variables would route the browsers elsewhere.
- The visual projects are the device projects of every engine — WebKit included, since it runs in the container — at scale 1 ([components.md](../ux/components.md#gallery-and-visual-regression)) and with reduced motion. Screenshots are taken in CSS pixels with animations stopped and the caret hidden, and compared with Playwright's default per-pixel colour threshold and no further tolerance.
- A spec calls `expectScreen(page, name)` (`e2e/support/visual.ts`) once the screen is ready; it refuses to run outside a visual project, waits for every font and fails when one failed to load, then compares the whole page (or the window, `viewportOnly`) with `<name>.png`. Parts that change between runs are masked (`mask`). Names are lowercase words joined by hyphens: `gallery-button-dark`. Self-tests in `e2e/visual/expect-screen.spec.ts` and `e2e/perf/helpers.spec.ts` prove each refusal; a unit test keeps the configuration strict (no tolerance beyond the per-pixel threshold, no update mode in the file). That a changed screen fails is Playwright's own comparison; an automated check of it would have to share a baseline and be overwritten by every `--update-snapshots` run, so it was checked by hand ([ADR-0015](../decisions/0015-visual-baselines-in-playwright-container.md#verification)).
- Colour schemes, contrast and locales are set by the spec (`page.emulateMedia({ colorScheme: 'dark' })`), one baseline per state.
- Baselines sit next to the spec: `e2e/visual/__screenshots__/<spec>/<project>/<name>.png`. A missing one is written on the first run, which fails; the next run compares. Changed screens get new baselines with `pnpm e2e --project 'visual-*' --update-snapshots` — only on purpose, after looking at the old and the new image, with the reason in the commit body.

## Performance tests

- The project `perf` runs the specs in `e2e/perf/` in Chromium as a phone, one test at a time; budgets are checked there against the production build ([Performance budgets](#performance-budgets)). Measurements on a busy machine vary, so CI runs them nightly (M00-14); the reference phone and the iPad are measured through the spike lab (M00-15a).
- `throttleCpu(page, rate)` (`e2e/support/perf.ts`) slows the page's main thread through the DevTools Protocol (`Emulation.setCPUThrottlingRate`); it refuses Firefox and WebKit, which have no such protocol. 4× stands for a mid-range phone on the laptop.
- `watchInteractions(page)`, called before `page.goto`, observes the Event Timing API from the start of every document; `take()` returns the interactions so far, each with its events, latency (input to next paint after its slowest event, as interaction to next paint), input delay and handler time, plus `performance.interactionCount`. Event Timing reports nothing under 16 ms, its smallest threshold, which every latency budget here is at least: `interactionPercentile(latencies, count, p)` ranks the unreported interactions below the reported ones and returns 0 when the percentile falls among them.
- Specs attach their numbers as JSON (`testInfo.attach`), so that nightly runs can compare them with a stored baseline.
- Self-tests in `e2e/perf/helpers.spec.ts` prove that a click with a 60 ms handler is reported with its handler time and that 4× throttling makes a fixed amount of work take at least 2.5 times as long.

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

A synthetic project generator (`packages/core/src/testing/generate.ts`, exported as `@scholion/core/testing`) creates realistic projects of 10, 100 and 300 pages with sources, footnotes, formulas and history. Nightly runs compare against the stored baseline; a regression > 10 % fails the job.

## Data-integrity tests

- Kill-during-write simulation in the memory adapter; partial temp files; corrupted payloads; missing update files; duplicated files from sync tools.
- Load must always succeed with a report, never lose acknowledged edits (edits older than the persistence window).

## Devices

- Automated: Playwright engines and device emulation.
- Real devices need a secure context (HTTPS or `localhost`) for OPFS, the service worker, Web Locks and Web Crypto. Use the HTTPS preview deployment of each push; `pnpm dev --host` over plain HTTP is for layout checks only. When the app runs in an insecure context it says so plainly and keeps data in memory only, with export still available.
- Manual each milestone: an Android phone (Chrome), an iPad (Safari tab and installed web app), a Linux laptop (Chromium and Firefox), Windows (Edge or Firefox), macOS (Safari) when available, plus one screen-reader pass ([../ux/accessibility.md](../ux/accessibility.md#testing)).

### Browser engines

Vitest browser mode and Playwright ask one function which engines to launch, `chooseEngines` in `packages/test-utils/src/engines.ts`:

- CI (`CI` set) runs Chromium, Firefox and WebKit.
- Locally, Playwright builds WebKit only for Ubuntu and Debian (and their derivatives), macOS and Windows. On other Linux distributions it is left out, and every run says so. Checked on 2026-11-29 on the maintainer's CachyOS laptop with Playwright 1.65.1: Chromium 159 and Firefox 159 run, WebKit fails because the Ubuntu libraries ICU 74, `libxml2.so.2` and libjxl 0.8 are missing. WebKit then runs in CI only (from M00-14), and real Safari is checked on the iPad.
- `SCHOLION_WEBKIT=1` tries WebKit anyway, `SCHOLION_WEBKIT=0` leaves it out.
- The visual projects are not affected: their browsers, WebKit included, run in Playwright's container ([Visual tests](#visual-tests)).
- Playwright's browsers are installed once per Playwright version: `pnpm --filter @scholion/test-utils exec playwright install chromium firefox webkit`. CI installs none: its browser jobs run inside Playwright's image, which carries the browsers and their system libraries ([platforms-release.md](platforms-release.md#continuous-integration)).

## Definition of done (every task)

1. Acceptance criteria of the feature IDs pass, with tests named after them.
2. `pnpm verify` is green: types, lint, dependency rules, licences, unit/property/browser tests, build, budgets, formatting.
3. Relevant e2e flows pass on phone, tablet and desktop viewports; keyboard-only path works; axe reports no violations.
4. All UI strings localized (en + de complete); pseudo-locale screenshots show no truncation; RTL-safe CSS.
5. No console errors or warnings; no new dependency without the justification line.
6. Offline still works; no new network request without opt-in and network-log entry.
7. Docs updated: spec deviations recorded as an ADR or spec edit; `PROGRESS.md` updated.
8. Changed screens pass the craft checklist ([design-system.md](../ux/design-system.md#craft-checklist)) and match their reference screens, in light and dark (skill `ux-review` for UI work).
