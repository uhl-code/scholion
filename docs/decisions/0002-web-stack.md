# ADR-0002: Web stack

- **Status:** Accepted (ESLint version superseded by [ADR-0014](0014-toolchain-baseline-2026-11.md): ESLint 10)
- **Date:** 2026-11-25
- **Related:** [../tech/architecture.md](../tech/architecture.md#technology-stack)

## Context

One codebase must deliver a production-grade, accessible, internationalized editor on browsers, desktop and mobile shells, maintained largely by an AI coding agent with a single human maintainer.

## Decision

TypeScript (strict) · pnpm workspaces + Turborepo · Vite · React 19 · React Aria Components for accessible primitives · Tailwind CSS 4 with CSS custom-property tokens · TanStack Router · Zustand for view state · ESLint 9 flat config + Prettier · Vitest + Playwright.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| Svelte 5 / SolidJS | Smaller bundles, fine-grained reactivity | Smaller ecosystem for editors, canvas and accessible primitives; less agent familiarity |
| Flutter (web + native) | One UI toolkit everywhere | Canvas-rendered text editing and accessibility on the web are weak; no ProseMirror ecosystem |
| React Native + web | Native mobile UI | Rich-text editing support is poor; duplicate effort for the editor |
| Radix/shadcn instead of React Aria | Popular | React Aria has stronger internationalisation (RTL, locales), touch and screen-reader behaviour |
| Biome instead of ESLint + Prettier | Fast, one tool | Missing plugins needed here (jsx-a11y depth, Lingui rules, dependency rules) |
| WebdriverIO instead of Playwright | Vendor-neutral foundation (OpenJS) | Weaker WebKit (Safari engine) fidelity in CI, which matters for iPad users |

TypeScript and Playwright originate at Microsoft; both are open source (Apache-2.0/MIT) and run locally without any Microsoft service. No Microsoft online service is required anywhere in the stack.

## Consequences

- Bundle discipline is necessary (React baseline cost): lazy loading of heavy modules and budgets in CI.
- Component behaviour comes from React Aria; styling stays fully custom per the design system.
