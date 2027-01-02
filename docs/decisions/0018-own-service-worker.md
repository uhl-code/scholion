# ADR-0018: A small service worker of our own instead of Workbox

- **Status:** Accepted
- **Date:** 2026-12-30
- **Related:** M00-07, M00-07a, PLT-01, PLT-05, [ADR-0014](0014-toolchain-baseline-2026-11.md) (supersedes its choice of vite-plugin-pwa 2 with Workbox 7), [platforms-release.md](../tech/platforms-release.md#web-app-pwa)

## Context

The plan was to generate the service worker with vite-plugin-pwa 2 and Workbox 7. Checked on 2026-12-30 with vite-plugin-pwa 2.0.0 and Workbox 7.4.1, reading their code and resolving their dependencies:

- The two bring 390 packages, of which 184 are not in our lockfile at all, most of them Babel plugins that compile Workbox for old browsers. All of them would run in our build.
- Workbox fetches a file without a revision, as our hashed files are, through the browser's HTTP cache (`cache: 'default'`). We need the opposite, because a browser keeps a 404 below `/assets/` for a year (M00-15c).
- When a newer version takes over, Workbox deletes every file that is not part of it. Another window that still runs the version before then loses what it has not loaded yet: a language, a dialog.
- The plugin's page script reloads every window as soon as the newer version takes over, also those whose user did nothing (PLT-05 forbids that).

What we need is small: keep the files of one version, answer from them, wait until the user lets the next version in.

## Decision

A service worker of our own, without dependencies:

- `apps/web/src/service-worker/` holds the code. `files.ts` decides what is kept and what is answered and takes the cache storage as an argument, so that it can be tested without a browser; `service-worker.ts` connects it to the browser's events.
- `apps/web/config/service-worker.ts` builds it as `/sw.js` after everything else is on the disk, with the list of every file that the host serves and the SHA-256 of each. It may import nothing but its own files.
- `apps/web/src/updates.ts` is the page's side: it registers the service worker and says when a newer version waits.

How it behaves:

- **All or nothing.** Each version has a cache of its own. It is installed only when every file has arrived from the host with the hash of the build (`integrity`), past the HTTP cache. A deployment in the middle can therefore never mix two versions in it. Nothing is copied from an earlier version: such a copy would keep the headers of its time, and whatever a script injected into a page had once put there.
- **Headers are part of a version.** The page and its files answer with the headers they were kept with, the security policy among them. The version therefore also changes with `_headers` and with the service worker's own code, or a stricter policy would never reach a browser that has the app already.
- **One version back.** When a version takes over, the one that was in use before stays and older ones go. A window that is still open on it finds its files. A newer version that the browser is just loading is left alone.
- **Nothing but the app.** Only files of the list are ever kept. Requests to other hosts, other methods and Cloudflare's own pages (`/cdn-cgi/`) pass by.
- **The user decides.** A newer version comes into use when the user presses its button, reloads the only window, or closes all windows and opens the app again. The reload needs help, because browsers go on with the old version: the service worker lets the new one in and answers with an empty page that loads the address again. That is also the way out of a version that does not start and so shows no button.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| vite-plugin-pwa with a generated Workbox service worker (ADR-0014) | Widely used; nothing to maintain | The four points above |
| vite-plugin-pwa with our own service worker (`injectManifest`) and `workbox-precaching` | Our own rules for updates | The same packages; the precache still deletes the version before and still reads through the HTTP cache |
| Taking unchanged files over from the version before | Saves most of the download of an update | Old headers, and content that nobody has checked since; both could be checked, at the price of more code |
| No service worker | Nothing to get wrong | No offline start (PLT-01) |

## Consequences

- About 100 lines for the service worker and as many again for its build and the page's side, which we maintain ourselves. What a library's users would have found, our tests have to: unit tests of every rule, and end-to-end tests of offline start and update in Chromium, Firefox and WebKit.
- **`/sw.js` must never disappear from the host.** A browser that gets a 404 for it keeps the version it has, for good. Taking the service worker back means to deploy one that calls `skipWaiting` when it is installed, deletes the `app-*` caches and unregisters itself; a version that must replace a harmful one at once calls `skipWaiting` when it is installed.
- An update loads the whole app again, at present about 2 MB, in the background. Once optional modules or large files belong to every version, unchanged files are worth taking over, with a check of their content and their headers.
- A browser holds up to two versions of the app, for a short time three.
- A host or proxy that changes a file (an injected script, "minification") keeps the app from being kept offline and from being updated. It still works online. The deployment test compares every file of the list with its hash, so that this does not happen unseen on our own host. The hashes come from the same host as the files: they guard against accidents, not against a host in the wrong hands.
- What a script injected into a page puts into the caches stays until the next version. The security policy is what keeps scripts out ([security-privacy-legal.md](../tech/security-privacy-legal.md)).
- A window that stays open during two updates in a row can miss a part that it loads late, and so can the page of a first visit that falls into a deployment. It then shows its usual message for that and works again after a reload.
- If a browser throws the files away but keeps the service worker, the app needs the network until the next version.
- Two versions can be open side by side, so what they store must be readable for both (M01-03b).
- Features to come need a rule of their own here: `share_target` (a POST request to the app), fonts loaded on demand, and the optional Pandoc module. Other caches than `app-*` and `state` are never touched.

## Verification

- `files.test.ts`, `service-worker.test.ts`, `update-notice.test.tsx` in `apps/web`; the deployment test for the host.
- `e2e/offline.spec.ts` and `e2e/updates.spec.ts`, in every engine, against a server that really stops and really gets newer versions, slow and broken ones too; `e2e/installable.spec.ts` with Chromium's own check.
- On the devices (M00-07b): the installed app starts in flight mode on the reference phone and took an update over with the button (both on 2027-01-01; not tried on the iPad, the maintainer's choice).
