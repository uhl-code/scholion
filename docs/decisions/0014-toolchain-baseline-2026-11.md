# ADR-0014: Toolchain baseline of November 2026

- **Status:** Accepted (Lighthouse CI superseded by [ADR-0016](0016-lighthouse-without-lighthouse-ci.md): the `lighthouse` package; the Babel route for Lingui's macros superseded by [ADR-0017](0017-lingui-native-macros.md); vite-plugin-pwa superseded by [ADR-0018](0018-own-service-worker.md))
- **Date:** 2026-11-29
- **Related:** [ADR-0002](0002-web-stack.md), [ADR-0005](0005-platform-shells.md), [ADR-0009](0009-i18n-lingui.md), [ADR-0011](0011-hosting-and-repository.md), [architecture.md](../tech/architecture.md#technology-stack), [i18n.md](../tech/i18n.md#ui-translation), [platforms-release.md](../tech/platforms-release.md#web-app-pwa), M00-02

## Context

The specs were written on 2026-11-25 and name some major versions that are no longer current. Before the first `package.json` (M00-03), the latest stable release and the licence of every stack item were checked against the npm registry, nodejs.org and the projects' own documentation on 2026-11-29; the exact versions are listed in `PROGRESS.md` ("Werkzeugversionen") and are pinned by the lockfile from M00-03 on. Most items are simply the current release of the version the specs already name (React 19, Tailwind CSS 4, Tiptap 3, Tauri 2). Seven points differ from the specs or need a decision:

1. **TypeScript 7.0** (the native compiler) is current. typescript-eslint declares `typescript <6.1` and eslint-plugin-lingui `^5 || ^6`; both need the JavaScript compiler API, which TypeScript 7 does not offer yet.
2. **ESLint 10** is current (10.0 in February 2026; 9.x is out of maintenance); the specs name 9. eslint-plugin-jsx-a11y (last release October 2024) declares ESLint ≤ 9 in its peer range.
3. **Lingui 6** replaces Lingui 5, which ADR-0009 and i18n.md name: ESM-only, Node ≥ 22.19, macros only from `@lingui/core/macro` and `@lingui/react/macro`, the catalog format configured as a formatter function (`@lingui/format-po`) instead of a `format` string, `i18n.date` and `i18n.number` deprecated in favour of `Intl`.
4. **Vite 8** (bundled by Rolldown) with `@vitejs/plugin-react` 6, **Vitest 5**, **vite-plugin-pwa 2** (Workbox 7), Tailwind CSS 4.3 and `@lingui/vite-plugin` 6 are current; their peer ranges fit together. `@vitejs/plugin-react` 6 compiles JSX with Oxc and no longer bundles Babel; Babel plugins run through `@rolldown/plugin-babel`, which `@lingui/vite-plugin` 6 expects together with `@lingui/babel-plugin-lingui-macro` (Babel 7.29+ or 8).
5. **Node.js 26** is the active LTS line, **pnpm 12** the current pnpm. Node no longer ships Corepack (none on the laptop with Node 26.13.1). Arch Linux (and CachyOS, the maintainer's laptop) ships the current Node line as `nodejs`, so the laptop will move to Node 27 when it is released.
6. **Lighthouse 12 and later** have no PWA category any more; installability can no longer be checked with Lighthouse.
7. **Cloudflare** recommends Workers static assets, not Pages, for new static sites. ADR-0011 left this choice to M00-15 "by Cloudflare's current recommendation".

## Decision

- **TypeScript 6.0** (strict) until typescript-eslint and eslint-plugin-lingui both support TypeScript 7; then a single task moves the whole workspace to 7.
- **ESLint 10** flat config. eslint-plugin-jsx-a11y is loaded through `@eslint/compat` (`fixupPluginRules`); if a rule breaks under ESLint 10, we switch to the maintained fork `eslint-plugin-jsx-a11y-x` instead of disabling rules.
- **Lingui 6.** ADR-0009's decision (Lingui, ICU MessageFormat, PO catalogs, extraction, lint rule) stands; only its version is superseded. Code imports macros from `@lingui/core/macro` and `@lingui/react/macro`, configures PO through `@lingui/format-po`, and formats dates, numbers, lists and relative times with `Intl` only (as i18n.md already requires). The Vite build transforms the macros with `@lingui/babel-plugin-lingui-macro` through `@rolldown/plugin-babel` (Babel 8), the route `@lingui/vite-plugin` 6 declares.
- **Vite 8, Vitest 5, vite-plugin-pwa 2, Tailwind CSS 4.3** as the build and test baseline.
- **Node.js 26 LTS and pnpm 12.** CI and `.node-version` use Node 26; `engines` states a minimum (`node >=26`), not an exact line, so that a newer Node on the laptop keeps working. pnpm is pinned with the `packageManager` field in the root `package.json` (pnpm switches to that version itself, and CI's pnpm setup reads it), not through Corepack. Dependency install scripts stay blocked except for an explicit allowlist in the workspace configuration (M00-03).
- **Installability without Lighthouse:** M00-07 checks it with the Chrome DevTools Protocol (`Page.getInstallabilityErrors`) in a Playwright test. Lighthouse CI stays for performance, accessibility and best practices ([quality.md](../tech/quality.md#performance-budgets)).
- **Hosting product: Cloudflare Workers static assets** on a free `workers.dev` subdomain. This answers ADR-0011's open point; everything else in ADR-0011 stands. The deployment remains plain static files with a `_headers` file and no server code, so a move to another static host stays cheap.
- **Future major versions:** Renovate opens the pull request; it is merged only when every plugin that depends on the tool declares support and `pnpm verify` is green. A major version that changes how we write code or what the specs say gets a spec edit or an ADR in the same commit.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| TypeScript 7 now, without type-aware lint rules | Much faster type checks | Loses the type-aware rules that catch floating promises and unsafe `any`; eslint-plugin-lingui would not load |
| TypeScript 7 for `pnpm typecheck`, TypeScript 6 for ESLint | Fast type checks and type-aware lint | Two compilers that can disagree on the same code; two versions to keep in step. Revisit if `verify:fast` exceeds 60 s |
| Stay on ESLint 9 | jsx-a11y works without a compatibility layer | 9.x gets no more fixes; newer plugin releases target 10 |
| Drop jsx-a11y and rely on axe-core in e2e | One plugin fewer | axe finds problems only in rendered screens that tests visit; the lint rules catch them while writing every component |
| Stay on Lingui 5 | No migration notes needed | Out of maintenance; nothing is written yet, so moving now costs nothing |
| Lingui macros through `@lingui/swc-plugin` and `@vitejs/plugin-react-swc` | No Babel in the build | SWC plugins are tied to exact `swc_core` versions and break on updates; `@lingui/vite-plugin` 6 declares the Babel route |
| Cloudflare Pages | Familiar; built-in preview URLs | No longer Cloudflare's recommendation for new sites; new features land in Workers first |

## Consequences

- No user-visible change; the decision only fixes which tools M00-03 onward install.
- `architecture.md`, `i18n.md`, `platforms-release.md`, `quality.md`, `AGENTS.md` and `.claude/rules/ui.md` name the new versions; ADR-0002, ADR-0009 and ADR-0011 point here from their status lines.
- The TypeScript 7 move is a later task, triggered by Renovate once the lint plugins support it; until then type checks are slower than they could be.
- If `@eslint/compat` cannot keep jsx-a11y working, the fork replaces it; the rule set stays the same.
- Lingui 6 is ESM-only: every package and script that loads Lingui is ESM, which the workspace is anyway.
- Exact versions live in the lockfile; this ADR records only major versions and the reasons for them.

## Verification

- M00-03: `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test` (Vitest 5) and `pnpm build` pass with these versions on Node 26, with pnpm taken from `packageManager`.
- M00-03a: `pnpm lint` runs typescript-eslint with type information, jsx-a11y (through compat or the fork) and the Lingui rules under ESLint 10, and the guard fixture tests fail when they should.
- M00-08: Lingui 6 macros compile in the Vite 8 build through `@rolldown/plugin-babel`, and `pnpm i18n:extract` writes PO catalogs through `@lingui/format-po`.
- M00-07: the installability test with `Page.getInstallabilityErrors` reports no errors.
- M00-15: the beta and preview deployments run on Workers static assets.
