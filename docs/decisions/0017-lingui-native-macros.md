# ADR-0017: Lingui's native macros and pseudo-locales made in the app

- **Status:** Accepted
- **Date:** 2026-12-25
- **Related:** M00-08, M00-08a, [ADR-0009](0009-i18n-lingui.md), [ADR-0014](0014-toolchain-baseline-2026-11.md) (supersedes its sentence that the Vite build transforms the macros with `@lingui/babel-plugin-lingui-macro` through `@rolldown/plugin-babel`, and the M00-08 line of its verification), [i18n.md](../tech/i18n.md)

## Context

ADR-0014 planned to compile Lingui's macros with Babel, because `@lingui/vite-plugin` 6 knew no other way when it was written. Checked on 2026-12-24 with Lingui 6.13.0:

- `@lingui/vite-plugin` 6.13 compiles the macros itself (`macroTransform: true`) with `@lingui/native-tools` 0.2, a Rust module by the Lingui team (MIT, published with provenance). Its Babel peers are optional now, and the option becomes the default in the next major version.
- `@lingui/native-tools` also has an extractor. A message's ID is a hash of its text as the macro writes it, so extraction and build must agree on that text. Two implementations can differ; one cannot.
- `@lingui/core` and `@lingui/react` still list the Babel form of the macros as a production dependency. It brings Babel, browserslist and `caniuse-lite` (CC-BY-4.0), which the dependency policy keeps out of the app (D-09), although nothing of it reaches the bundle.
- Lingui can write a pseudo-locale while compiling, for left-to-right text only, and it wants a catalog file per pseudo-locale.

## Decision

- **Macros through `@lingui/native-tools`**, in the build and in Vitest (`macroTransform: true`), and extraction through its `createSwcExtractor()`. Babel no longer touches our code. One version of the module for the plugin and the CLI, held by an override in `pnpm-workspace.yaml`.
- **No Babel among the app's production dependencies:** overrides remove `@lingui/babel-plugin-lingui-macro` below `@lingui/core` and `@lingui/react`. As a development tool it stays: `@lingui/cli` depends on it, and importing `@lingui/cli/api`, as the build does, loads it and `@babel/core`. Both therefore belong to the code the build trusts, and `caniuse-lite` stays within "development tools only" (D-09).
- **Pseudo-locales are made at run time** from the compiled English messages (`packages/i18n/src/pseudo.ts`): no catalog that could fall behind, none that translators see, and both `en-XA` and `ar-XB` keep values, elements and plural forms, which property tests prove. Their code is a lazy chunk of about 1 KB.
- **A build stops** at a message without a translation in any catalog, before the English text would stand in for it, at a message ICU cannot read, and at a message in the code that no catalog knows (`apps/web/config/messages.ts`).

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| Babel through `@rolldown/plugin-babel` (ADR-0014) | Lingui's oldest implementation | Another plugin in the build, slower, a licence exception for `caniuse-lite` in the app; on the way out in Lingui |
| Lingui's Babel extractor with the native transform | One pre-1.0 module less for extraction | Two implementations that must agree on every message ID; Lingui advises against it |
| Lingui's own pseudo-localization | No code of ours | No right-to-left form; catalogs to keep in step |

## Consequences

- `@lingui/native-tools` is younger than 1.0. Its output is checked by tests that build a small app with the real configuration, and by `pnpm i18n:compile`; if it fails us, the Babel route of ADR-0014 still works, and the message IDs are the same by Lingui's design.
- Lingui loads its configuration through jiti, which would run what lies ready in the shared folder `/tmp/jiti`; the build, Vitest and the package scripts switch that cache off (`JITI_FS_CACHE=false`).
- When Lingui stops listing the Babel macros as a production dependency, the two overrides go.
- Nothing a user sees depends on this choice.
