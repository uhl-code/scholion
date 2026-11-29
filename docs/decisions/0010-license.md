# ADR-0010: Licence

- **Status:** Accepted (decision D-02 by the maintainer)
- **Date:** 2026-11-25

## Context

The app is free for everyone and should stay that way. It combines permissive dependencies (MIT, Apache-2.0, BSD), CC BY-SA data (CSL styles and locales), SIL OFL fonts, and an optional GPL module (Pandoc WASM, downloaded separately). Distribution will include Google Play and F-Droid (D-06) and may later include the Apple App Store, whose terms are widely considered incompatible with GPL-licensed code unless all copyright holders grant an exception.

## Options

| Licence | Effect | App stores | Fit |
|---|---|---|---|
| **MPL-2.0** | Changes to project files must stay open; combining with other code is allowed | Compatible | Keeps the project open without restricting reuse; permissive dependencies fine |
| MIT or Apache-2.0 | Maximum reuse, also in closed products | Compatible | Simplest; others may build closed versions |
| GPL-3.0 / AGPL-3.0 | Strongest copyleft for derivatives | Friction (needs an explicit additional permission for app stores) | Protects against closed forks; Pandoc could be bundled |

## Decision

- **MPL-2.0** for all project code.
- **CC BY 4.0** for the documentation in `docs/`.
- The optional Pandoc module remains a separate download under its own GPL licence, with a source link shown before download.

## Consequences

- M00-01 adds the unmodified MPL-2.0 text from mozilla.org as `LICENSE`, the CC BY 4.0 notice for `docs/`, and `"license": "MPL-2.0"` in every `package.json`. Per-file headers are optional: MPL-2.0 Exhibit A allows the notice in a `LICENSE` file where recipients would look for it.
- A licence check in CI keeps dependencies compatible; `THIRD_PARTY_NOTICES` is generated at build time.
- Contributions are accepted under the same licence with a DCO sign-off (`Signed-off-by`) once contributions open.
- The SignPath Foundation (free Windows signing) requires an OSI-approved licence — MPL-2.0 qualifies.
