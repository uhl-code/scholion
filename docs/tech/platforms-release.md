# Platforms, builds and releases

## Targets

| Platform | Delivery | Minimum | Milestone |
|---|---|---|---|
| Any modern browser (Chrome, Edge, Firefox, Safari, Samsung Internet, Brave; last two major versions) | Installable PWA | iOS/iPadOS 17, Android 10 | M00/M01 |
| Linux x64/arm64 | Tauri app: AppImage, .deb, .rpm, Flatpak | glibc of Ubuntu 22.04, WebKitGTK 4.1 | M08 |
| Windows 10/11 x64/arm64 | Tauri app: NSIS installer and MSI | WebView2 (bundled bootstrapper) | M08 |
| macOS 12+ (universal) | Tauri app: .dmg | — | M08 |
| iOS/iPadOS, Android | PWA first; native store apps after the M11 spike | iOS 15+, Android 8+ (Tauri defaults) | M11 |

The PWA is the reference platform. Native shells add: real folders and file watching, MCP sidecar, OS keychain, file associations, deep links, auto-update, and storage that is not subject to browser eviction.

## Web app (PWA)

- **Manifest**: name, short name, maskable icons, `display: standalone`, `start_url`, `scope`, theme colours per scheme, `launch_handler: { client_mode: "focus-existing" }`, `share_target` (captures into the inbox; Android/Chromium), `file_handlers` for `.scholion` (Chromium desktop).
- **Service worker** (Workbox 7 via vite-plugin-pwa 2): precache the app shell; cache lazy chunks, fonts and WASM after first use; never cache user data; navigation fallback for offline start.
- **Installability** is tested in Chromium with the DevTools Protocol (`Page.getInstallabilityErrors`), because Lighthouse 12 and later no longer check PWAs ([ADR-0014](../decisions/0014-toolchain-baseline-2026-11.md)).
- **Updates**: a new service worker waits; the save indicator area shows "New version — reload". Reload only on user action, never while an editor has unsaved composition or focus.
- **Hosting**: static files on Cloudflare Workers static assets, on a free `workers.dev` subdomain until the own domain exists ([ADR-0011](../decisions/0011-hosting-and-repository.md), [ADR-0014](../decisions/0014-toolchain-baseline-2026-11.md)). No server code, so another static host such as Codeberg Pages stays possible. Hashed assets cached immutably for a year; `index.html` and the service worker revalidated on every load (`no-cache`), so that a new version is never hidden behind an old copy. Cloudflare gives a missing file under `/assets/` the same year-long rule, and browsers keep that 404 (measured 2026-12-05 against the beta: Chromium 159 for `fetch` and module scripts, Firefox 159 for `fetch`): harmless while every page asks only for the files of its own build, but a page of an older version that loads a chunk after a deployment caches its 404, which would then break that chunk if the older version returned (a rollback). The service worker (M00-07) therefore keeps every file of its version and fetches them past the HTTP cache. Security headers via `_headers` ([security-privacy-legal.md](security-privacy-legal.md#headers-and-content-security-policy)).
- **Channels**: stable (`app.<domain>`), beta (`beta.<domain>`), preview deployment per pull request. Until the own domain exists (M00-15): the beta is the Worker `scholion-beta` on `scholion-beta.<subdomain>.workers.dev`, deployed from every push to `main`; every pull request from a branch of this repository whose latest push is the repository owner's gets a preview, a version of that Worker under the alias `pr-<number>` (`pr-<number>-scholion-beta.<subdomain>.workers.dev`), which does not replace the beta. Pull requests from forks get none, so that nobody else's pages appear under our address, and neither do Renovate's, which would put unreviewed dependency code there. Previews work once the first deploy of the beta has created the Worker. A preview serves the pull request's built files, its `_headers` included, with `main`'s Worker configuration: a change to `apps/web/wrangler.jsonc` shows only on the beta, after the merge (seen in M00-15). Configuration: `apps/web/wrangler.jsonc` (no Worker code, `send_metrics: false`, Cloudflare's request logs off, a missing file answers 404: Cloudflare's single-page fallback would serve `index.html` for a missing hashed script under the year-long cache rule of `/assets/*`; how in-app paths reach `index.html` is decided with the router in M00-05a) with `apps/web/public/_headers` and `.assetsignore`, which keeps the Vite manifest out.
- **Cross-origin isolation**: not used (decided in M00-15). It is needed only for `SharedArrayBuffer`, and neither Loro nor Argon2id with p = 1 needs that; so the app sends `Cross-Origin-Opener-Policy: same-origin` for its own protection but no `Cross-Origin-Embedder-Policy`. Because the app loads nothing cross-origin, isolation stays possible if a later module needs it; that would be a new decision.

## Desktop (Tauri 2.x)

- Stay on Tauri 2.x (2.13 as of 2026-11-29) until 3.0 is stable and its migration guide is published (3.0 alphas appeared in November 2026).
- The shell loads the same web build. Rust code stays small: file watching, folder scope persistence, OS keychain (`keyring`), MCP sidecar management, native menu, updater glue.
- **Plugins**: fs (scoped to user-chosen folders), dialog, updater, deep-link (`scholion://`), single-instance, window-state, opener (http/https/mailto only), process (relaunch after update), http (for user-configured endpoints such as WebDAV, which the web CSP cannot allow).
- **Capabilities**: least privilege per window; IPC commands validate inputs; devtools disabled in release builds; CSP identical to the web app.
- **Updater**: signed update manifests and artifacts (minisign key; private key offline + CI secret); manifest served from the static host or the release page.
- **Linux prerequisites** for development on Arch-based systems (e.g. CachyOS): `webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg xdotool` plus `rustup`.

### Code signing

| OS | Options |
|---|---|
| Windows | SignPath Foundation: free certificate for open-source projects with an OSI licence and automated public builds (applications can be declined for very small projects); individual open-source certificates from commercial CAs (from about €49/year); unsigned at first (SmartScreen warning) |
| macOS | Apple Developer Program (99 USD/year) for signing and notarization — not for now (D-05). Until then: unsigned builds with documented install steps (Gatekeeper override), or the PWA. |
| Linux | Flathub builds from source (free); AppImage/deb/rpm checksums and optional GPG signatures |

## Mobile (M11)

- The PWA stays the primary mobile channel (free, instant, no store review).
- Native store apps are built after a spike comparing **Tauri 2 mobile** with **Capacitor**, on these criteria: storage persistence and file access (Files app, iCloud Drive, Android SAF), share target, keyboard accessory bar behaviour, pen input, WebView performance with large documents, plugin availability, build on Linux + CI, maintenance effort. Tauri mobile is functional but younger than its desktop support; plugin gaps are expected.
- **iOS builds** need macOS with Xcode: a Mac with administrator rights, or CI with macOS runners (GitHub Actions macOS runners are free for public repositories; Codemagic gives personal accounts 500 free macOS build minutes per month).
- **Stores** (decided 2026-11-25): Google Play (one-time 25 USD; new personal accounts must complete closed testing before production — check the current policy) and F-Droid (free; builds from source with free-software dependencies only, which constrains the shell choice). Google announced developer verification for apps outside Play from September 2026; F-Droid opposes it — check its state in M11-02. No Apple App Store for now (D-05).
- **Encrypted projects on mobile:** native shells hide content in the app switcher while an encrypted project is open (Android `FLAG_SECURE`, a cover view on iOS); unlock by passkey uses the platform's biometrics.
- Store obligations: privacy labels ("no data collected"), EU Digital Services Act trader-status declaration, encryption export questions (standard encryption only), age rating, accessibility information.

## Continuous integration

| Trigger | Jobs |
|---|---|
| Every push/PR | install (frozen lockfile), formatting, lint, typecheck, dependency rules, unit + property tests, browser tests (Vitest browser mode; Chromium, Firefox, WebKit), build, bundle-size budget, licence check, `pnpm audit`, e2e (Chromium, Firefox, WebKit; phone/tablet/desktop viewports), axe, guard self-test, visual regression, pseudo-locale screenshots, preview deploy (the owner's pull requests from this repository, through `workflow_run`) and its deployment test |
| `main` | all of the above + deploy beta channel and its deployment test |
| Tag `v*` | release notes, desktop builds (Linux, Windows, macOS), signing, updater manifest, SBOM (CycloneDX), stable deploy, MCP npm package |
| Nightly | long property tests, performance benchmarks against baseline, `pnpm audit` (advisories appear without a change of ours), export validators (LibreOffice, Tectonic, Typst, Pandoc) |

- **Workflows** (M00-14): `.github/workflows/ci.yml` runs on every pull request and every push to `main` (and by hand), in parallel jobs on Ubuntu 24.04: *Checks* (formatting, lint, types, dependency rules, licences, `pnpm audit`, build, bundle budget), *Unit, property and browser tests*, *End-to-end* once per engine (its phone, tablet and desktop projects, axe included), *End-to-end guards*, and *Visual comparison*. Within a job every check runs even after an earlier one failed, so that one run shows every problem. A new push to a pull request cancels its running check; every push to `main` runs to the end. GitHub switches off scheduled workflows of a public repository after 60 days without activity; the nightly run then needs a click to start again. `.github/workflows/nightly.yml` runs the `perf` project (its JSON report kept for 30 days), the property tests with `FC_NUM_RUNS=10000`, and `pnpm audit`. Rows above whose feature does not exist yet join with their tasks: pseudo-locale screenshots M00-08, preview and beta deploys M00-15, the comparison with a performance baseline with the generator of quality.md, export validators M06, the tag jobs M12.
- Pull-request jobs name their Playwright projects instead of running all, because `perf` runs nightly; together they select every other project (with the setup projects these depend on), and the nightly run selects `perf` — a test in `e2e/support/ci.test.ts` keeps both true when projects are added.
- Every job starts with checkout (credentials not kept on the runner) and the shared setup `.github/actions/setup` (a composite action, which Forgejo runs too): pnpm from `packageManager`, Node from `.node-version` (an exact version, which Renovate raises after the release age), and `pnpm install --frozen-lockfile`. The pnpm store is cached by setup-node, keyed by the lockfile; GitHub lets a pull request's caches be read by that pull request only, so none can plant packages for `main`. The licence check keeps no cache in CI ([architecture.md](architecture.md#dependency-policy)).
- **Browsers in CI:** every job that launches browsers — unit, property and browser tests (the network guard's self-test starts browsers too), end-to-end per engine, the guards' self-test and the nightly performance run — runs inside Playwright's image for the installed version, pinned by the same digest as the visual tests (`e2e/support/browser-server.ts`, ADR-0015), as user 1001 like Playwright's own example. The image carries the browsers and their system libraries, so CI downloads neither: in the first run, installing the system libraries from Ubuntu's mirrors took a minute on some runners and over twenty on others. The visual job stays on the runner, because it starts that image as a container of its own. A test keeps every browser job in the image and every image reference equal to the visual tests' one.
- **Deployment** (M00-15): `.github/workflows/deploy.yml` builds the web app for every push to `main` and every pull request in a *Build* job without secrets and keeps `apps/web/dist/` as an artifact for a day; for a push to `main`, its *Deploy the beta* job downloads that artifact and runs `wrangler deploy`. `.github/workflows/preview.yml` runs when a *Deploy* run of a pull request from this repository, pushed by its owner, has succeeded (`workflow_run`; concurrency per pull request, decided only for such runs): GitHub runs it from the default branch, its job checks out `main`, installs `main`'s lockfile, downloads the pull request's artifact and runs `wrangler versions upload --preview-alias pr-<number>`. The Cloudflare token and account ID are secrets of the GitHub environment `cloudflare`, which only `main` may use; only these two jobs name it, and only their wrangler step receives the secrets. Before wrangler, both jobs refuse a built app that contains anything but plain files and folders (`scripts/src/deploy/`), because wrangler follows symbolic links and a link to the process environment would publish the token. Neither job builds or tests anything, runs code of a pull request, or restores a cache: the only code that runs with the token is `main`'s, the pull request contributes only static files, which wrangler uploads as data. `workflow_run` exists on GitHub only; a move to Forgejo needs another way to keep the token from pull requests. After each deployment, a job of its own — *Check the beta* in `deploy.yml`, *Check the preview* in `preview.yml` — runs the deployment test ([quality.md](quality.md#deployment-tests)) inside Playwright's image: without an environment or secret, with `main`'s code, the same artifact as the deployment as its model, and no cache; the preview's check shares the preview's concurrency group, so a newer push cancels it. Its browsers open only Cloudflare's trace page, never the pull request's pages, because this job runs in the default branch's context. A pull request that changes the deployment test is checked with `main`'s version until it is merged. wrangler runs with `WRANGLER_SEND_METRICS=false`, `WRANGLER_SEND_ERROR_REPORTS=false`, `DO_NOT_TRACK=1` and `WRANGLER_HIDE_BANNER=true` (its update check belongs to the banner); it still asks npm for its newest version after an unexpected configuration field or an error, which it offers no switch for (accepted). The deployment does not wait for the CI workflow: a red push to `main` would still deploy the beta, so `main` should receive only changes whose pull request was green — enforced once the maintainer sets the recommended branch rule. `scripts/src/ci/deploy.test.ts` keeps these rules.
- Failed end-to-end and visual jobs keep their traces and differing screens as artifacts for seven days.
- Every step's command is one plain `pnpm` call without `${{ … }}` expressions (values reach commands through `env`), the token may only read the repository (`contents: read`, no job raises it), workflows start only on our pushes, pull requests, a schedule or a click (never `pull_request_target`), secrets appear only in the wrangler steps of the two deploying jobs (below), and `TURBO_TELEMETRY_DISABLED=1` holds for every job; tests in `scripts/src/ci/` keep these rules and the SHA pins (`workflows.test.ts`; the secrets in `deploy.test.ts`).
- Third-party CI actions are pinned by commit SHA, with the version as a comment beside it; dependency updates via Renovate (works with GitHub and Forgejo) with a minimum release age of three days.
- **Renovate** (`renovate.json`): `config:recommended` plus SHA pins for actions; `minimumReleaseAge` three days with one more day of buffer, because pnpm enforces its own three days for every resolved package and would reject a companion package published a little later; versions still pending never become pull requests (`internalChecksFilter: strict`); its pull requests are rebased whenever `main` moves on (`rebaseWhen: behind-base-branch`), so that CI checks what a merge would give — a lockfile change on `main` can break an older pull request without a textual conflict (seen 2026-12-05); security fixes wait the same three days (`vulnerabilityAlerts`), since pnpm would refuse a younger version, and the nightly audit reports the advisory meanwhile. A regex manager finds Playwright's container image (ADR-0015) in `e2e/support/browser-server.ts` and updates its tag and digest together; one group holds the image and Playwright's npm packages, so that both move in one pull request. Microsoft's registry reports no publish dates, so the image is exempt from the age check (else Renovate would hold it forever); when it arrives before the npm packages are old enough, the version test keeps that pull request red until they join it. A new digest for an unchanged version of an action or of the image means a moved tag — an incident to look into, not an update — so Renovate never proposes one. `scripts/src/ci/renovate.test.ts` keeps the age, the image and the digest rules in place.
- **Repository host:** GitHub with GitHub Actions (D-03, [ADR-0011](../decisions/0011-hosting-and-repository.md)). Workflows avoid GitHub-only features where an equivalent exists, so that a later move to Forgejo Actions on Codeberg stays cheap.

## Versioning and releases

- App: Semantic Versioning; Conventional Commits; changelog generated per release (Changesets in the monorepo).
- File format: separate `formatVersion`; old formats readable forever; migrations with automatic backup ([architecture.md](architecture.md#resilience)).
- MCP package and protocol versions independent and documented.
- Release checklist: skill `release-check` ([../../.claude/skills/release-check/SKILL.md](../../.claude/skills/release-check/SKILL.md)).

## Costs

| Item | Cost | Needed for |
|---|---|---|
| Static hosting, repository, CI for public repos | free | Everything web |
| Domain | about 10–20 € per year | Own address (optional; free subdomains work) |
| Apple Developer Program | 99 USD per year | iOS App Store and macOS notarization (optional) |
| Google Play registration | 25 USD once | Play Store (optional) |
| Windows code signing | free (SignPath, if accepted) or from about €49 per year | No SmartScreen warning (optional) |
| macOS CI minutes | free tiers (see above) | iOS builds without own Mac (optional) |

## References (verified 2026-11-25)

- Tauri 2.12 (Sept 2026), 3.0 alpha (Nov 2026), mobile requirements (Xcode for iOS, iOS 15 / Android 8 minimums): https://tech-insider.org/tauri-tutorial-cross-platform-rust-app-2026/
- SignPath Foundation free OSS signing: https://signpath.org/
- Codemagic free tier for personal accounts: https://docs.codemagic.io/billing/pricing/
- Codeberg CI options: https://docs.codeberg.org/ci/actions/
