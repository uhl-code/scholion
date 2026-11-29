# ADR-0009: Internationalisation with Lingui and PO catalogs

- **Status:** Accepted (version superseded by [ADR-0014](0014-toolchain-baseline-2026-11.md): Lingui 6)
- **Date:** 2026-11-25
- **Related:** [../tech/i18n.md](../tech/i18n.md), I18N-*

## Context

The UI ships in English and German from the start, more than 30 languages later, with community translators, ICU plurals, RTL, type safety and lazy loading.

## Decision

Lingui 5: macros (`t`, `<Trans>`), ICU MessageFormat, extraction CLI, PO catalogs per locale (translator-friendly, Weblate-native), compiled lazy-loaded catalogs, ESLint rule against unlocalized strings.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| i18next + react-i18next | Very widespread | JSON catalogs less translator-friendly; ICU via plugin; weaker extraction |
| FormatJS (react-intl) | ICU-native, robust | More boilerplate (message IDs and descriptors) |
| Paraglide | Compile-time, type-safe, tiny | Smaller translator tooling ecosystem for PO/Weblate |

## Consequences

- Build integrates Lingui's Vite plugin and macro transform.
- Translator comments are mandatory for ambiguous strings.
