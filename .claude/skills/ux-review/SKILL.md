---
name: ux-review
description: Review changed UI with real screenshots on phone, tablet and desktop sizes, in light and dark, German and pseudo-locales — for clarity, minimalism, consistency with the design system, and keyboard use. Use before a UI task is done, or when the maintainer says a screen feels wrong.
argument-hint: "[route or component, e.g. /dev/gallery or the sketch view]"
---

# UX review

Specs: `docs/ux/principles-and-layout.md`, `docs/ux/interaction.md`, `docs/ux/design-system.md` (craft checklist, "do not ship" list), `docs/ux/components.md`, `docs/ux/accessibility.md`, `docs/ux/onboarding-and-help.md` for first-run screens. Visual target: `docs/ux/reference/index.html`.

## Steps

1. **Scope.** Find the affected screens and states from the diff, or use `$ARGUMENTS`.
2. **Screenshots.** Start the dev server in the background if it is not running (`pnpm dev`). Use the screenshot helper in `e2e/tools/` (create it once if missing) to capture each screen:
   - viewports 390 × 844 (phone), 820 × 1180 and 1180 × 820 (iPad), 1440 × 900 (laptop);
   - light and dark; locales `de`, `en-XA` (length) and `ar-XB` (RTL);
   - empty, typical and long-content states; error and offline where relevant.
   Save them under `test-results/ux/<date>-<topic>/` (deviceScaleFactor 1 for your own checks, 2 for images the maintainer will see).
3. **Compare with the reference.** Where a reference screen exists (`docs/ux/reference/index.html`, open it with Playwright at the same viewport and theme), put both screenshots side by side and list every difference in hierarchy, spacing, type, colour and tone. Differences are either fixed or justified in `components.md`.
4. **Look at every image** and judge against the craft checklist, and:
   - Can a first-time user tell within three seconds what to do? Is there exactly one primary action?
   - Can anything go: hidden until needed, merged, or removed?
   - Tokens, 4 px spacing grid, type scale, alignment, contrast, visible focus, margin rail and block markers as specified.
   - Touch targets ≥ 44 px; nothing hidden under the on-screen keyboard; no horizontal scrolling at 320 px.
   - Microcopy (voice table), consistent glossary terms, no truncation in `de`/`en-XA`, correct mirroring in `ar-XB`.
5. **Keyboard.** Walk the flow keyboard-only: tab order, shortcuts from interaction.md, Escape, focus return.
6. **Second opinion.** For larger changes ask the `ux-reviewer` and `a11y-auditor` subagents in parallel; check their findings before acting.
7. **Fix** what is clearly wrong; keep judgement calls for the maintainer.
8. **Report** in German: what was checked, what was fixed, open judgement calls. Send the two to four most telling screenshots, and say what he should try on which device (Android phone, iPad, laptop).
