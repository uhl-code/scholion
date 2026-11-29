# ADR-0011: Hosting and repository

- **Status:** Accepted (decisions D-03 and D-04 by the maintainer; hosting product settled by [ADR-0014](0014-toolchain-baseline-2026-11.md): Workers static assets)
- **Date:** 2026-11-25
- **Related:** [../tech/platforms-release.md](../tech/platforms-release.md)

## Context

The app is static files. CI must run tests on Linux and build desktop apps for Linux, Windows and macOS (later Android). The maintainer already hosts static projects on Cloudflare.

## Options

| Concern | Option | Notes |
|---|---|---|
| Static hosting | **Cloudflare** (Pages or Workers static assets) | Free, global CDN, `_headers` support, preview deployments |
| | Codeberg Pages | Non-profit, EU; simpler, fewer features |
| Repository + CI | **GitHub** | Free CI for public repos incl. macOS runners; best Claude Code integration (GitHub Action, cloud sessions) |
| | Codeberg | Non-profit, EU; Woodpecker CI or Forgejo Actions (limited hosted runners, self-hosted possible); no macOS runners |
| | Codeberg primary + GitHub mirror | Values-aligned primary home; macOS/iOS builds on the mirror or Codemagic |

## Decision

- **Repository and CI:** GitHub with GitHub Actions, public repository.
- **Hosting:** Cloudflare on a free subdomain, with a preview deployment per pull request and a beta and a stable channel. Whether Pages or Workers static assets is used is settled in M00-15 by Cloudflare's current recommendation for new static sites.
- **Domain:** bought right after the final name is chosen (D-01) and before the public beta. Browser storage is bound to the address (origin), so users' projects must never live on a temporary address; the free subdomain serves development and previews only.

## Consequences

- Workflows avoid GitHub-only features where an equivalent exists, so that a move to Forgejo Actions on Codeberg stays cheap.
- Deployment uses a scoped Cloudflare API token stored as a CI secret, never in the repository.
- Data that the maintainer created on the free subdomain moves to the final domain through the archive export and import (APP features); the old address then redirects.
