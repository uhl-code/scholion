---
name: i18n-sync
description: Extract new UI strings, complete the German catalog, keep other locales consistent, and check plurals, glossary terms, length and RTL. Use after adding or changing user-visible text.
allowed-tools: Bash(pnpm i18n:*)
---

# i18n sync

Specs: `docs/tech/i18n.md` (tiers, address forms, typography), `docs/product/glossary.md` (terms in EN/DE/FR), voice table in `docs/ux/design-system.md`.

## Steps

1. `pnpm i18n:extract`.
2. List new and changed messages and the locales where they are missing.
3. **German** — translate yourself:
   - glossary terms exactly; address form per D-07 (impersonal, "du" only where unavoidable);
   - ICU placeholders untouched; plural categories `one`/`other`;
   - German typography: „…“ quotes, non-breaking space in "z. B.", "§ 1", "S. 3".
4. **Other locales** that already exist: hand the new messages to the `i18n-translator` subagent; its drafts stay marked for review (fuzzy) until a reviewer confirms them.
5. **Translator context:** add a comment to every ambiguous message (where it appears, what a placeholder holds, length limits).
6. `pnpm i18n:compile`, then look at the changed screens in `en-XA` (length) and `ar-XB` (RTL) — the screenshot helper from `/ux-review` does this.
7. **Report** the message count per locale and any string that needs the maintainer's choice of wording.
