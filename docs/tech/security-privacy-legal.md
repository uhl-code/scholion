# Security, privacy and legal

## Threat model

| Asset | Threat | Main controls |
|---|---|---|
| Unpublished work, notes, sources | Script injection through pasted HTML, imported files, PDFs, SVGs, CSL styles | Strict CSP, DOMPurify, no raw HTML rendering, PDF.js without eval, safe XML parsing, sanitized SVG |
| Same | Malicious archives | Zip-slip and zip-bomb limits, checksum verification |
| Same | Prompt injection via material sent to AI; manipulative AI answers | Material fenced as data, review of every change, parse-only handling, no auto-open links ([ai-interop.md](ai-interop.md#prompt-injection-safeguards)) |
| Same | Over-reaching MCP clients or file agents | Folder scoping, read/propose default, opt-in apply per project, no `.scholion/` writes by agents |
| Same | Sync provider compromise, curious cloud, leaked backups or archives | Encrypted projects: only ciphertext leaves the device ([encryption.md](encryption.md)) |
| Same | Theft, loss or forensic copy of a device | Encrypted projects with lock and auto-lock; keys only in memory ([encryption.md](encryption.md#unlocking-and-locking-enc-03)) |
| Same | Eavesdropping on the network, also recording for later decryption | HTTPS only, HSTS, hybrid post-quantum key exchange where browsers support it; content of encrypted projects encrypted before transfer ([encryption.md](encryption.md#in-transit-enc-09)) |
| Same | Loss through browser eviction or crashes | Persistence request, Safari guidance, atomic writes, backups, recovery mode |
| App integrity | Compromised dependency or build | Lockfile, script allowlist, pinned CI actions, Renovate delay, licence and audit checks, SBOM, reproducible builds as goal |
| App integrity | Tampered desktop updates | Signed updater artifacts; keys offline |
| Privacy | Tracking, accidental data flows | No telemetry, opt-in per external service, network log |

## Headers and Content Security Policy

Web (served via `_headers`) and desktop use the same policy:

```
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'wasm-unsafe-eval';
  style-src 'self' 'unsafe-inline';
  img-src 'self' blob: data:;
  font-src 'self';
  connect-src 'self' https://doi.org https://api.crossref.org https://openlibrary.org
              https://eutils.ncbi.nlm.nih.gov https://api.openalex.org https://api.zotero.org
              https://raw.githubusercontent.com;
  worker-src 'self' blob:;
  frame-src 'none'; frame-ancestors 'none'; object-src 'none';
  base-uri 'none'; form-action 'none'; manifest-src 'self';
  upgrade-insecure-requests;
  require-trusted-types-for 'script'
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
X-Content-Type-Options: nosniff
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-origin
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
NEL: {"max_age":0}
```

- `style-src 'unsafe-inline'` is needed for KaTeX and editor inline styles; scripts stay strict.
- Trusted Types are enforced with named policies for DOMPurify output, math rendering and the URLs of the app's own workers (`new Worker` takes no plain string then, inside a worker neither; `packages/crypto` therefore has the app start its Argon2id worker) (hardening in M12; report-only earlier: until then `require-trusted-types-for 'script'` stands in a `Content-Security-Policy-Report-Only` header with `report-to nowhere`, a report group that no `Reporting-Endpoints` or `Report-To` header defines, so violations show in the console and in end-to-end tests, and nothing is sent. Without any `report-to`, WebKit ignores a report-only policy and logs an error on every page (seen in M00-15b); Firefox and WebKit log Trusted Types reports as errors, which the console guard counts, Chromium at the info level, which it does not).
- HSTS is sent without `preload` until the own domain exists; `workers.dev` belongs to the `.dev` top-level domain, which browsers already know as HTTPS-only.
- `NEL` with `max_age` 0 tells browsers to keep no Network Error Logging policy for the site (W3C Network Error Logging; only Chromium-based browsers implement it). Without it, Cloudflare adds its own `NEL` and `Report-To` headers on `workers.dev`, and Chromium would send reports of failed requests to `a.nel.cloudflare.com` without opt-in; when the response carries a `NEL` header, Cloudflare adds neither (measured on a preview, M00-15c), also not on revalidations (304). Cloudflare's `! NEL` in `_headers` removes nothing, because it acts only on headers that earlier `_headers` rules set. The deployment test proves this for the page, a script, a missing file and their revalidations on every deployment. Responses that Cloudflare makes itself — its `/cdn-cgi/` pages such as the trace page, and its own error pages — still carry its `NEL`; the next response of the site removes that policy again (accepted residual). With the own domain, the zone's Network Error Logging switch goes off, which ends it.
- `apps/web/public/_headers` carries this policy with these two steps; a test reads the block above and compares (`apps/web/config/deployment.test.ts`).
- The spike lab of M00 (`spikes/lab/public/_headers`, [platforms-release.md](platforms-release.md#web-app-pwa)) serves a stricter policy of its own, because it loads nothing but its own files and builds its pages with DOM calls: `default-src 'none'` with `'self'` only where the lab needs it (`'wasm-unsafe-eval'` for the WebAssembly of the spikes, `data:` images for its empty icon), Trusted Types enforced with one allowed policy name, `lab-worker` (M00-09a: browsers with Trusted Types refuse a plain URL in `new Worker`; the Argon2id page and, since M00-09h, the unlock page and its storage worker create the policy through `src/shared/worker-url.ts`, so that each passes the URL of its own worker and nothing else, while the header, on every page of the lab, limits only the name), `Cross-Origin-Embedder-Policy: require-corp`, which with COOP makes it cross-origin isolated and gives its timers a resolution of microseconds, and `X-Robots-Tag: noindex, nofollow`. The headers it shares with the app carry the app's values; `spikes/lab/config/deployment.test.ts` compares them with the block above, and `vite preview` of the lab serves the same file, plus `Cache-Control: no-store`: its 304 answers carry none of these headers, and WebKit then refuses a worker (Cloudflare's carry them).
- `connect-src` lists only fixed opt-in services. Features that talk to user-chosen hosts (WebDAV, own AI endpoints) run in the desktop app through the Tauri HTTP plugin, because a static web CSP cannot allow arbitrary hosts.
- HTML previews (review packages, HTML export preview) render in sandboxed iframes without `allow-scripts`, from `blob:` URLs.

## Input handling

- All HTML (paste, docx via mammoth, imports) goes through DOMPurify with an allowlist; then mapped to schema nodes — never inserted as HTML. A lint rule of our own (`scholion/unchecked-html`, [architecture.md](architecture.md#workspace-conventions)) refuses the calls and properties of the browser that turn text into HTML any other way, `DOMParser` included (tests may read with it). It reads names in our own code, so three things are left to others: what a program computes at run time to the enforced Trusted Types; a page made from a `blob:` or `data:` address to `sandbox` on its frame, which the first file preview brings along with a check; and what libraries do inside, above all ProseMirror, which parses pasted HTML itself ([ADR-0004](../decisions/0004-editor-prosemirror.md)), to the sanitizing step before them (M01).
- Markdown never renders raw HTML except recognized `<!-- comment: … -->` and generator signatures.
- SVG images are sanitized; scripts and external references removed.
- PDF.js runs with `isEvalSupported: false` and without scripting.
- CSL and other XML is parsed without external entity resolution.
- JSON from AI answers is parsed (optionally repaired), validated with zod, never evaluated.

## Desktop specifics

- Tauri capabilities: least privilege; file access only within user-chosen folders; opener limited to `http`, `https`, `mailto`; no shell execution; devtools off in release; IPC inputs validated.
- MCP sidecar starts only when the user enables it and lists exactly which folders it can see.

## Supply chain

- pnpm with frozen lockfile in CI; dependency lifecycle scripts blocked except an explicit allowlist (`allowBuilds` in `pnpm-workspace.yaml`, each entry with a reason; an unreviewed build script fails the install).
- Instructions for AI agents that a package brings along (“skills”, which pnpm 12 offers to install) are refused under `permissions` in the same file: text from a dependency is data, and the instructions of this repository are written here (M00-05d, TanStack Router).
- Renovate with a minimum release age of three days, security fixes included: pnpm would refuse a younger version anyway. A new advisory shows the next morning in the nightly `pnpm audit`; an urgent fix younger than three days goes through `minimumReleaseAgeExclude` (next point).
- pnpm enforces the same three days for every resolved version, transitive ones included (`minimumReleaseAge`); a version whose publish time the registry does not report fails the install instead of passing (`minimumReleaseAgeIgnoreMissingTime: false`, so an offline resolution needs fully cached metadata). It also refuses a release whose provenance is weaker than that of earlier releases (`trustPolicy: no-downgrade`); packages that never had provenance are covered by the age rule only. Exceptions name one exact version each, with the maintainer's consent and the reason beside it in `pnpm-workspace.yaml` (`trustPolicyExclude`; a test refuses ranges and whole packages): since M00-15d `chromium-bidi@157.0.8090-0`, which Lighthouse brings through puppeteer-core — its source moved into Chromium, whose release account has published it without provenance since 2026-09-30 ([ADR-0016](../decisions/0016-lighthouse-without-lighthouse-ci.md)). A newer version fails the install until it is reviewed the same way. An urgent security fix younger than three days goes into `minimumReleaseAgeExclude` with a comment and is removed again after three days.
- Development tools run without telemetry or update checks: Turborepo's telemetry is switched off in the root scripts (and for the whole CI job), its update check and its self-written `AGENTS.md` block in `turbo.json` (`noUpdateNotifier`, `agentGuidance: false`); a test in `scripts/` keeps all of these settings in place. wrangler (deployment, M00-15) runs with `send_metrics: false`, `WRANGLER_SEND_METRICS=false` and `WRANGLER_HIDE_BANNER=true`, which also skips its update check; only after a configuration warning or an error does it still ask npm for its newest version, which it offers no switch for (accepted residual). Lighthouse (M00-15d) runs through its Node API, which never prompts and never starts the error reporting of its CLI (`enableErrorReporting: false` as well), under the Node guard of the tests, which lets its process reach only loopback; its Chromium gets chrome-launcher's switches against background traffic, resolves only the deployment's host and sends no WebRTC outside a proxy ([quality.md](quality.md#lighthouse)); its reports stay with the CI run.
- Playwright's browsers (tests only, never shipped) are downloaded by `playwright install` from Microsoft's CDN over HTTPS, outside the lockfile's integrity hashes, the release-age rule and the provenance rule; their version follows the reviewed `playwright` package. This residual risk is accepted for test tooling. CI downloads none: its browser jobs run inside Playwright's container image (next point), which carries the browsers; `PLAYWRIGHT_DOWNLOAD_HOST` is never set.
- The browser-mode test server of Vitest listens on loopback only, runs headless, and never loads the Vitest UI (which fetches Google Fonts); a test in `scripts/` keeps these settings. Its RPC may write files in the repository, and Playwright starts Chromium without its sandbox, so test pages never run untrusted scripts: before hostile content (SVG, HTML, PDF) is rendered in a browser test, it goes into a sandboxed iframe or a project without file writes (`api.allowWrite: false`). Its browsers run behind a trap proxy per engine that refuses and reports every request outside loopback ([quality.md](quality.md#no-live-network)). The Lighthouse job (M00-15d) is the one place where CI runs a deployment's scripts in a browser without its sandbox: the beta's, which is `main`'s reviewed code. Accepted residual: someone who controlled the beta (a takeover of the Cloudflare account, already worse on its own) and had an exploit for the pinned Chromium could leave a process behind in that job's container, read the Actions runtime token of the following artifact step and write Actions cache entries for `main`; no job that deploys restores a cache, so the Cloudflare token stays out of reach. On the laptop the sandbox stays on.
- The end-to-end tests serve the production build with `vite preview` on `127.0.0.1` only, on a fixed port with `--strictPort` and never reusing a server that is already running; their browsers run behind a trap proxy that refuses and reports every request outside loopback ([quality.md](quality.md#end-to-end-tests)). A test in `e2e/` keeps these server settings, and another those of the deployment test's model, `vite preview` on `127.0.0.1:4392` ([quality.md](quality.md#deployment-tests)). `vite preview` serves the headers of `_headers` as Cloudflare does (`apps/web/config/headers.ts`, since M00-15b), so every end-to-end test runs under the deployed policy, and gives every address the answer it gets there (`apps/web/config/addresses.ts`, since M00-05c): the page for the paths that `_redirects` hands to the app, 404 for a missing file, for `_headers`, `_redirects`, `.assetsignore` and for what `.assetsignore` keeps out, under any spelling of their paths, a 307 from `/index.html` to `/`, and no CORS headers. It refuses to start without `_headers`, and with a rule or a further page it does not understand. Difference: over its plain HTTP the policy lacks `upgrade-insecure-requests`, because WebKit would otherwise ask for the page's scripts on `https://127.0.0.1` (Chromium and Firefox spare loopback addresses).
- The visual tests run their browsers in Playwright's container image from `mcr.microsoft.com` (tests only, never shipped; about 2 GB with Ubuntu packages under many licences), and CI runs every job that launches browsers inside it as user 1001 ([platforms-release.md](platforms-release.md#continuous-integration)); it is pinned by digest and fetched by a command of its own (by hand on the laptop, in a step of its own in CI), outside the lockfile's integrity, release-age and provenance rules like the browsers above; Renovate proposes a new tag and digest without an age check, because the registry reports no publish dates, but never a new digest for the same tag ([platforms-release.md](platforms-release.md#continuous-integration)): a hostile image would run with the host's network and could reach every loopback service and the internet directly, since the trap proxy covers only the browsers. Test runs never pull it; they check that its version label matches the installed Playwright and that Docker's API is on this machine. The container shares the host's network and serves `playwright run-server` on `127.0.0.1:4391`, reachable by every program on the machine; its browsers run behind the trap proxy, and the configuration refuses Playwright's variables that would bypass it ([ADR-0015](../decisions/0015-visual-baselines-in-playwright-container.md)).
- `pnpm dev --host` opens the dev server to the local network, so it serves only `apps/web`, `packages/` and `node_modules/` (`server.fs.allow`), never the rest of the repository.
- CI actions pinned to commit SHAs; minimal token permissions. The Cloudflare token (to be limited to Workers Scripts: Edit on one account, the narrowest scope that deploys; checked by its owner, since CI cannot read it) is a secret of the GitHub environment `cloudflare`, which only `main` may use; repository secrets are not used, because any workflow on any pushed branch could read those. Only the wrangler step of the beta job (push to `main`), of the preview job (`workflow_run`, run from the default branch) and, during M00, of the spike lab's deploy job (push to `main`) receives it; none of them runs code of a pull request, builds or tests anything, and a pull request contributes only the static files it built, which must be plain files and folders (no symbolic links, which wrangler would follow) ([platforms-release.md](platforms-release.md#continuous-integration)). Workers Scripts: Edit cannot be limited to one Worker, so the one token deploys both the beta and the lab; a second token would not narrow what either could do, and the lab adds only a second job per push to `main` that holds it, running the same code. A test keeps no `.env` file in the repository, since wrangler would read one (it could, for example, point the token at another API host).
- The reference decryptor of the encryption (`packages/crypto/reference/`, M00-09d) needs five Python packages from PyPI. They never reach the app: `pnpm crypto:reference` installs them into an environment of its own in `node_modules/.cache/`, wheels only (a source package would run code while it is built), every file held to a SHA-256 in `requirements.txt`. `pnpm audit` and the licence checker read only the pnpm lockfile and do not cover them; `requirements.txt` names their licences, and Renovate updates them after the same three days.
- Licence checker and `pnpm audit` in CI; SBOM (CycloneDX) attached to releases.
- No runtime code, fonts or styles loaded from third-party origins.

## Privacy

- **No telemetry, analytics, cookies or advertising IDs.** Not in the app, not on the website.
- External requests only after opt-in per service; each request is logged locally (APP-11).
- Error reports are user-initiated: "Report a problem" composes a local text (versions, settings, error message — no content) to copy; nothing is sent automatically.
- The static host necessarily sees IP addresses when the app is loaded; this is disclosed in the privacy policy.
- What the app keeps on the device outside projects is listed in [data-model.md](data-model.md) ("Device-local state"), such as the chosen language in `localStorage`; it is never sent anywhere, and the privacy policy names it.
- Student data in title-page templates (name, matriculation number) stays in the project and is only written into exports.

## Legal checklist (to be verified by the maintainer; this is not legal advice)

- **Licence of the project** — MPL-2.0 for code, CC BY 4.0 for the documentation in `docs/` ([ADR-0010](../decisions/0010-license.md)), CC0 for sample projects and template content ([ADR-0013](../decisions/0013-cc0-samples-and-templates.md)).
- **Third-party notices** generated at build time (`apps/web/config/notices.ts` writes `third-party-notices.txt` with the licence text of every npm package in the build, those of workers and stylesheets included, and stops when one brings none, when a file cannot be traced to its package, or at Tailwind's `@plugin` and `@config`, which bring styles in without a trace) and shown in Settings → About; CSL styles and locales (CC BY-SA 3.0, attribution), fonts (SIL OFL), optional Pandoc module (GPL; source link and licence shown before download).
- **Reserved font names** — the OFL reserves "Source" (Adobe) and "Plex" (IBM) and forbids them for modified versions without written permission. The app ships the files Google Fonts offers under these names, through Fontsource: one WOFF2 file per script, cut from the full font. Whether that is a modification, and whether Google's agreements with both owners cover its reuse, is not documented where we looked (2026-12-24). It is common practice; whoever wants certainty ships the owners' unmodified files instead, which hold all scripts in one file.
- **Website obligations** — check whether an Impressum under § 5 DDG is required for the project website; privacy policy under GDPR Art. 13 covering hosting logs, opt-in services and app stores.
- **Name** — trademark search (DPMA, EUIPO, USPTO) and domain before the first public release.
- **App stores** — Digital Services Act trader-status declaration (non-trader if there is no commercial activity), privacy labels, encryption export questions, age ratings.
- **Accessibility law** — the German BFSG/European Accessibility Act target commercial products and services; the app follows WCAG 2.2 AA regardless.
- **Cyber Resilience Act** — obligations attach to products made available in the course of a commercial activity; a free, non-monetized open-source app by an individual is generally outside its scope. Re-check before any monetization or organisational change.
- **Security contact** — `SECURITY.md` with a contact address and coordinated disclosure policy.
