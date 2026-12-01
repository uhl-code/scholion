# ADR-0015: Visual baselines render in Playwright's container

- **Status:** Accepted
- **Date:** 2026-12-01
- **Related:** [quality.md](../tech/quality.md#visual-tests), [components.md](../ux/components.md#gallery-and-visual-regression), [ADR-0014](0014-toolchain-baseline-2026-11.md), M00-13b, M00-14

## Context

Visual regression tests compare screenshots with stored baselines ([quality.md](../tech/quality.md#test-levels)). A baseline is only useful when every machine that runs the comparison renders the same pixels. The maintainer's laptop runs CachyOS, CI runs Ubuntu (M00-14). Text rendering depends on more than the browser build: the system's fonts and fallback choices, FreeType and fontconfig settings, and for Firefox and WebKit the system libraries they link. The two machines differ in all of these, so a baseline made on one fails on the other. Playwright's own documentation says the same: compare screenshots only in the environment that made the baselines.

Two further facts shape the choice. Playwright's WebKit does not run on CachyOS (quality.md, "Browser engines"), so the laptop alone cannot make WebKit baselines. And Docker is on the laptop and on GitHub's Ubuntu runners; Playwright publishes an image per release (`mcr.microsoft.com/playwright`, Ubuntu 24.04 with the three browsers and their fonts), free and without an account.

## Decision

- The browsers of the visual projects run in Playwright's image for exactly the installed Playwright version, pinned by the digest of its index (`e2e/support/browser-server.ts`); the laptop and CI use the same image, so their baselines agree. A unit test fails when the image's tag and the installed playwright-core differ, and the start compares the image's own version label too, because Docker ignores the tag when a digest is given.
- Only the browsers run there: `playwright run-server` of the installed playwright-core, mounted read-only into the container, so nothing is downloaded at run time. The test runner, its guards (network trap, console guard) and `vite preview` stay on the host; Playwright passes the trap's proxy to the remote browsers as a launch option. The container shares the host's network (`--network=host`) so that both sides meet on `127.0.0.1`.
- The server listens on `127.0.0.1:4391` only. playwright-core refuses connections whose Host or Origin header is not loopback, so web pages cannot reach it; other programs on the machine can, as they can reach any local port, so the server is no boundary on a machine shared with untrusted users. A random path would not change that: the server names its path to anyone who asks (`GET /json`). The run counts the server as ready only once the container has printed that it listens, so a program that took the port first is never mistaken for it.
- The container runs as the image's unprivileged user, drops all capabilities, cannot gain privileges, never pulls, and ends itself after an hour if a run is aborted; the next run replaces a container left behind. Docker's API must be on this machine (a `unix://` or `npipe://` endpoint): a remote Docker host would receive the run's traffic outside the Node guard, which does not see child processes.
- The configuration refuses to load when Playwright's own variables `PW_TEST_CONNECT_WS_ENDPOINT`, `PW_TEST_CONNECT_EXPOSE_NETWORK` or `PW_TEST_CONNECT_HEADERS` are set: they would point every project at another browser server, and `exposeNetwork` replaces the trap proxy with the server's own, which connects directly. For the same reason the visual projects set only `wsEndpoint` and a timeout as connect options.
- Test runs never fetch the image. It is fetched once by a command (`node support/browser-server.ts pull` in `e2e/`); a run without it stops with that command.
- Baselines live next to their spec (`e2e/visual/__screenshots__/<spec>/<project>/<name>.png`) without a platform suffix, because they come from the container only. They are compared with Playwright's default per-pixel colour threshold and no further tolerance.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| Baselines made in CI only, no comparison on the laptop | No container locally | Visual changes show up only after a push; the task's local check is impossible; new baselines must be copied back from CI artifacts |
| Separate baselines per machine (a suffix for laptop and CI) | No container | Two sets to keep in step; laptop baselines drift unnoticed; still no WebKit on the laptop |
| The whole Playwright run in the container | One environment for everything | The container needs Node 26 and pnpm, which the image does not ship; the guards and the build would run in another environment than every other test |
| Tolerances large enough to absorb rendering differences | No container | Hides real one-pixel changes (the check of M00-13b shows that a single added full stop is 10 pixels) |

## Consequences

- The visual projects need Docker. Without it, the `browser-server` setup fails with a message, and other projects still run (`pnpm e2e --project 'chromium-*'`).
- The image is about 2 GB, fetched once per Playwright version. CI fetches it in its own step and may cache it (M00-14). When Renovate raises Playwright, the image reference must be raised in the same pull request; the version test makes a forgotten one fail.
- WebKit runs locally in the visual projects, although not in the device projects (quality.md, "Browser engines").
- The image contains Ubuntu packages under many licences, GPL among them. It is a test tool that is fetched, never shipped or redistributed, like the browsers themselves; the dependency policy for the app bundle is unaffected.
- `--network=host` means the browsers could reach the network directly; as on the host, every request goes through the trap proxy, which allows loopback only.

## Verification

- M00-13b: 18 baselines (three engines × three form factors × light and dark) of the placeholder page made in the container and compared green on the laptop; a page with one added full stop fails the comparison.
- M00-13b: `e2e/visual/network.spec.ts` shows in every visual project that the network trap stops an HTTP request and an HTTPS tunnel sent by the container's browsers.
- M00-14: CI compares the same baselines green with the same image. If it does not, the difference and its cause are recorded here before any tolerance is added. **Result (2026-12-01, pull request #1):** the 18 baselines made on the laptop compared green on GitHub's `ubuntu-24.04` runner with the same image, without any tolerance. Fetching the image by digest took 37 s there and the comparison 26 s, so CI does not cache the image: restoring a 2 GB cache would take about as long and use a fifth of the repository's 10 GB cache.
