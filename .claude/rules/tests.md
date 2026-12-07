---
paths:
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "**/*.prop.test.ts"
  - "e2e/**"
  - "packages/test-utils/**"
  - "apps/*/src/testing/**"
  - "packages/*/src/testing/**"
---

# Test rules

Spec: [quality.md](../../docs/tech/quality.md).

- The file name chooses the Vitest project: `*.test.ts` unit, `*.prop.test.ts` property, `*.test.tsx` component (happy-dom), `*.browser.test.ts(x)` real browsers ([quality.md](../../docs/tech/quality.md#test-levels)). A package gets `test:prop` or `test:browser` with its first such file; a test in `scripts/` says what is missing.
- Test names start with the feature ID they prove: `it('SKZ-07: Mod+J parks the selection without moving focus', …)`.
- Property tests (fast-check) for invariants: CRDT commands, ledger identity, merges, segmentation, round trips, numbering, sync convergence. Print the seed on failure; keep shrinking enabled. Local runs use the default `numRuns`; nightly runs raise it through an environment variable (the ADR-0003 spike properties excepted, quality.md).
- Domain-free helpers live in `packages/test-utils`, which imports no other package; generators and simulators that build a package's values live in that package's `src/testing/` (`@scholion/<package>/testing`, [architecture.md](../../docs/tech/architecture.md#workspace-conventions)); fixtures live in `fixtures/`. Never copy a sample project into a test — load it.
- No network: lookups, AI answers and sync providers use recorded fixtures. The exceptions are the deployment test in `e2e/deployment/` (`pnpm e2e:deployment`) and the Lighthouse run in `e2e/lighthouse/` (`pnpm e2e:lighthouse`), never in `pnpm e2e` or `verify`, which check a deployed site and reach only it ([quality.md](../../docs/tech/quality.md#deployment-tests), [Lighthouse](../../docs/tech/quality.md#lighthouse)). Guards fail a test that requests anything but loopback, even when the error is caught — in every Vitest project, in Vitest's main process and in e2e ([quality.md](../../docs/tech/quality.md#no-live-network)); in Node a stopped connection fails with `ERR_NETWORK_GUARD`, in browsers the trap proxy answers 502 (403 for a tunnel). Browser test files of one engine run one after another, so the trap knows which test a request belongs to.
- No sleeps: fake clock in unit tests; Playwright auto-waiting and web-first assertions in e2e.
- e2e specs end in `.spec.ts` and import `test` and `expect` from `e2e/support/test.ts` (the deployment test from its own `e2e/deployment/test.ts`, without these guards), which fails a test on console errors or warnings and on requests outside loopback from the browser or the spec's own Node code ([quality.md](../../docs/tech/quality.md#end-to-end-tests), with the limits listed there); remote responses are recorded and served with `page.route(…).fulfill(…)`, every redirect hop included. Local test servers listen on `127.0.0.1`.
- e2e selectors use roles and accessible names (`getByRole`, `getByLabel`), never CSS classes. Core flows also run keyboard-only. Every e2e test runs on the phone, tablet and desktop projects unless it is device-specific.
- Each view and dialog has an axe check in `e2e/a11y/`.
- Screenshot baselines change only on purpose: look at the old and new image before updating, and say why in the commit body.
- A bug fix starts with a failing regression test.
- Never weaken an assertion or skip a test to get green; `.only` and `.skip` never reach a commit.
