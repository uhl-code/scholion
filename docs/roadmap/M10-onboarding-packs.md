# M10 — Onboarding, templates, discipline packs, focus and help

**Goal:** first-time users succeed without help; every discipline finds its templates and tools; focus and planning features support long projects.

**Feature IDs:** HELP-02…06, SKZ-12, FOC-01, FOC-03, FOC-04, TXT-17, TXT-20 (pack snippets), APP-19, EXP-12 (polish), COL-01 (polish).

**Specs:** [onboarding-and-help.md](../ux/onboarding-and-help.md), [discipline-packs.md](../product/discipline-packs.md), [research-foundations.md](../product/research-foundations.md).

## Tasks

- [ ] **M10-01 Tutorial.** Five-step interactive tour in a temporary project; skip/resume; platform-specific shortcut labels; touch variants.
- [ ] **M10-02 Hints.** Hint engine with triggers H1–H10, once-only, one per session, setting to disable.
- [ ] **M10-03 Example projects.** The three samples from `fixtures/samples/` as in-app examples (copy on open), localized intro notes.
- [ ] **M10-04 Pack format.** Versioned pack definitions (templates, block presets, numbering, citation presets, checks, export presets, glossary seeds); loading and combining packs per project.
- [ ] **M10-05 Packs.** Law DE, common law, law FR, natural sciences, formal sciences, humanities, social sciences — content per discipline-packs.md including text snippet sets, localized.
- [ ] **M10-06 Template gallery.** List with preview, search, apply (outline, pack, numbering, style, preset).
- [ ] **M10-07 Section templates.** Insertable Prüfungsschemata and sub-structures (SKZ-12).
- [ ] **M10-08 Focus sessions.** Start line (what, when, where), optional timer modes, end-of-session next step, session log.
- [ ] **M10-09 Progress and planning.** Words per day, section status overview, budgets; backward planning with buffers that recalculates from actual pace; no streaks.
- [ ] **M10-10 Read aloud.** Platform speech with sentence highlighting.
- [ ] **M10-11 Help center.** Offline Markdown articles (en/de), palette `?` search, shortcut sheet, "Report a problem" text composer.
- [ ] **M10-11a Shortcut customisation (APP-19).** Settings → Keyboard: change any shortcut, conflict detection against platform, browser and screen-reader keys, reset.
- [ ] **M10-12 Usability test round 2.** Run the protocol; fix critical findings; record results.

## Demo script

1. A fellow student who has never seen the app uses it on their own phone; completes T1–T2 unaided.
2. Choose "Juristische Hausarbeit (Gutachten)"; the outline, numbering, citation style and Word preset are set.
3. Start a focus session with a one-line plan; end it with a next step; reopen the project tomorrow and see "Where was I?".

## Exit criteria

- Usability round 2 passes (≥ 80 % unaided, SUS ≥ 80); all P0/P1 templates available in en/de.
