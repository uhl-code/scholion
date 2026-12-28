---
paths:
  - "apps/web/**"
  - "packages/ui/**"
  - "packages/editor/**"
---

# UI rules

Specs: [principles-and-layout](../../docs/ux/principles-and-layout.md), [interaction](../../docs/ux/interaction.md), [design-system](../../docs/ux/design-system.md), [components](../../docs/ux/components.md), [accessibility](../../docs/ux/accessibility.md). Visual target: [reference screens](../../docs/ux/reference/index.html).

- Build components to the measurements and states in components.md; when a screen has a reference screen, match its hierarchy, spacing and tone. Deviate only for a reason, and record the reason in components.md.
- Before calling UI work done, go through the craft checklist in design-system.md.

- One primary action per screen; everything else appears when needed (progressive disclosure). If a control is not needed for the current step, it does not belong on screen.
- Interactive primitives come from React Aria Components (or `packages/ui` wrappers around them). No clickable `div`s, no custom focus handling where React Aria provides it.
- Styles use tokens only (`var(--…)` / Tailwind theme generated from `packages/ui/tokens.json`): no raw hex values, no ad-hoc font sizes, spacing from the scale. Animate only `transform` and `opacity`; nothing may shift layout after it appeared. Logical properties only (`margin-inline-start`, `inset-inline-end`), never left/right.
- Themes light, dark, high contrast and reading room must all work; never encode meaning by colour alone.
- Motion uses the motion tokens and respects `prefers-reduced-motion`; the orchestrated "Formulate" transition is the only signature motion.
- Touch targets ≥ 44 × 44 px on touch layouts, pointer targets ≥ 24 × 24 px. Check 320, 390, 820 and 1440 px widths and the on-screen keyboard on phones.
- Every action has a keyboard path; shortcuts are registered in the central keymap and match [interaction.md](../../docs/ux/interaction.md). Never take shortcuts that browsers, operating systems or screen readers need.
- Focus is always visible; dialogs return focus to their trigger; no focus traps except modal dialogs and open lists and menus.
- Text through Lingui 6 macros (`<Trans>` and `useLingui` from `@lingui/react/macro` in components, `msg` and `t` from `@lingui/core/macro` elsewhere; dates and numbers through `Intl`, never `i18n.date`/`i18n.number`), with ICU plurals and translator comments for ambiguous strings; the product name only via `APP_NAME`; a title or other user content inside `<Trans>` only as a component without children, never as a bare value ([i18n.md](../../docs/tech/i18n.md#ui-translation)). Microcopy follows the voice table in design-system.md (sentence case, verbs on buttons, errors say what to do).
- Empty, loading, error and offline states are designed, not left blank; destructive actions are undoable instead of confirmed where possible.
- Every new component appears in `/dev/gallery` with all states, both themes and RTL.
- Editor code: user content stays in ProseMirror/Loro; never keep a second copy of document state in React or Zustand.
