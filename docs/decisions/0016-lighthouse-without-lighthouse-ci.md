# ADR-0016: Lighthouse without Lighthouse CI

- **Status:** Accepted
- **Date:** 2026-12-06
- **Related:** M00-15d, [ADR-0014](0014-toolchain-baseline-2026-11.md) (supersedes its line "Lighthouse CI stays for performance, accessibility and best practices"), [quality.md](../tech/quality.md#lighthouse), [security-privacy-legal.md](../tech/security-privacy-legal.md#supply-chain), [platforms-release.md](../tech/platforms-release.md#continuous-integration)

## Context

quality.md sets a Lighthouse budget of ≥ 95 / 100 / 100 for performance, accessibility and best practices. ADR-0014 assumed Lighthouse CI (`@lhci/cli`) would measure it. M00-15d needs it after each beta deployment, in a CI job without secrets, with results that stay with the run.

Checked on 2026-12-05 against the npm registry:

- `@lhci/cli` 0.16.1 pins `lighthouse` 13.6.0 and installs 323 packages. Among them are `@sentry/node` and OpenTelemetry (Lighthouse 13.6's opt-in error reporting), plus Express and Inquirer. Its upload command can send reports to Google's temporary public storage; one setting selects it.
- `lighthouse` 13.7.0 alone installs 73 packages and no Sentry package (its CLI keeps a small Sentry client of its own for opt-in error reports). Its Node API never prompts and never starts that error reporting.
- Lighthouse CI adds three things the task needs: several runs, a median, and assertions against minimum scores.

Every current Lighthouse also brings `chromium-bidi` 157.0.8090-0 through `puppeteer-core`, and so would `@lhci/cli`. Every puppeteer-core since 25.13.0 pins that version, and puppeteer-core itself is published with provenance.

- chromium-bidi's source moved into Chromium. Since 157.0.8080-0 (2026-09-30), Chromium's release account `chrome-devtools-npm`, a listed maintainer of the package, has published it without npm provenance.
- Releases 10.4.0 to 17.x came from GitHub Actions with provenance.
- pnpm's `trustPolicy: no-downgrade` therefore refuses the install.

## Decision

- **Lighthouse through its Node API.** `pnpm e2e:lighthouse` (`e2e/lighthouse/`) runs `lighthouse` 13.7 three times against a deployment:
  - Chromium is Playwright's, started with `chrome-launcher` 1.2.3, with its sandbox except in CI's container.
  - Lighthouse runs with `enableErrorReporting: false`, and the run's Node process under the Node guard of the tests (loopback only).
  - Only the deployment's host is resolved, and WebRTC goes only through a proxy, of which there is none.
  - The median of each category is judged against the budget row of quality.md.
  - The JSON and HTML reports are kept as an artifact of the CI run for 30 days.

  The median and the assertions are a few dozen lines of our own, covered by unit tests. Details are in [quality.md](../tech/quality.md#lighthouse).
- **One provenance exception.** `pnpm-workspace.yaml` lists `chromium-bidi@157.0.8090-0` under `trustPolicyExclude`, with the reason. The maintainer agreed on 2026-12-06.
  - Entries name one exact version each; a test refuses ranges and whole packages.
  - A newer chromium-bidi fails the install until it is reviewed and the maintainer agrees again. A Renovate pull request that needs one turns red and goes to him.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| Lighthouse CI (`@lhci/cli`) | Spec wording; runs, median and assertions built in | 323 packages incl. Sentry and OpenTelemetry; pins an older Lighthouse; an upload command one setting away from public storage; needs the same chromium-bidi exception |
| `lighthouse` without the exception, Lighthouse 13.6 or an override to an older puppeteer-core | No policy exception | 13.6 brings Sentry; puppeteer-core 25.13 and later pin the same chromium-bidi; overriding puppeteer-core below Lighthouse's declared range is unsupported |
| Exempt all chromium-bidi versions | No maintenance per version | Later versions would arrive unreviewed, guarded only by the three-day age rule |
| No Lighthouse until chromium-bidi has provenance again | No exception | The budget stays unmeasured, possibly for good |

## Consequences

- Users: none directly. The beta is measured after each deployment.
  - The first run scored 100 / 100 / 96, because Chromium asked for a missing `/favicon.ico` and logged the 404 as an error. A placeholder favicon now answers it (M00-07 turns it into the icon set).
- Licences: `lighthouse`, `chrome-launcher`, `puppeteer-core` and `chromium-bidi` are Apache-2.0, and `pnpm licenses:check` passes. None of them ships in the app.
- Supply chain: 57 new lockfile entries, all for the `e2e` workspace package. There is one provenance exception, reviewed per version.
- Maintenance: a Lighthouse update that changes puppeteer-core's chromium-bidi version needs a new reviewed exception. Report changes that matter to us (category ids, `runtimeError`) are caught by the zod schema in `e2e/lighthouse/budget.ts`.

## Verification

- Unit tests `M00-15d …` in `e2e/lighthouse/budget.test.ts` cover the budget from quality.md, the median, the failure cases and the Chrome switches.
- `scripts/src/ci/deploy.test.ts` keeps the job without secrets, after the beta's check, with its reports kept only as an artifact.
- `scripts/src/workspace.test.ts` keeps `trustPolicyExclude` to exact versions.
- The first Lighthouse job on `main` after this change scores the beta ≥ 95 / 100 / 100 (M00-15d "Done when").
