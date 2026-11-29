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
- **Hosting**: static files on Cloudflare Workers static assets, on a free `workers.dev` subdomain until the own domain exists ([ADR-0011](../decisions/0011-hosting-and-repository.md), [ADR-0014](../decisions/0014-toolchain-baseline-2026-11.md)). No server code, so another static host such as Codeberg Pages stays possible. Hashed assets cached immutably, `index.html` and the service worker never cached. Security headers via `_headers` ([security-privacy-legal.md](security-privacy-legal.md#headers-and-content-security-policy)).
- **Channels**: stable (`app.<domain>`), beta (`beta.<domain>`), preview deployment per pull request.
- **Cross-origin isolation** (COOP/COEP) only if a WASM module needs `SharedArrayBuffer`; decided in M00 (the app loads nothing cross-origin, so it is possible).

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
| Every push/PR | install (frozen lockfile), lint, typecheck, dependency rules, unit + property tests, browser tests (Vitest browser mode; Chromium, Firefox, WebKit), build, bundle-size budget, licence check, e2e (Chromium, Firefox, WebKit; phone/tablet/desktop viewports), axe, visual regression, pseudo-locale screenshots, preview deploy |
| `main` | all of the above + deploy beta channel |
| Tag `v*` | release notes, desktop builds (Linux, Windows, macOS), signing, updater manifest, SBOM (CycloneDX), stable deploy, MCP npm package |
| Nightly | long property tests, performance benchmarks against baseline, export validators (LibreOffice, Tectonic, Typst, Pandoc) |

- Third-party CI actions are pinned by commit SHA; dependency updates via Renovate (works with GitHub and Forgejo) with a minimum release age of three days.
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
