# M12 — Hardening and release 1.0

**Goal:** production quality in every language, for every user, on every platform — then release 1.0.

**Feature IDs:** I18N-01 (Tier 1 reviewed, Tier 2 beta), I18N-03, A11Y-01…04 (audit), A11Y-03, HELP-07, APP-07 polish.

**Specs:** [i18n.md](../tech/i18n.md), [accessibility.md](../ux/accessibility.md), [security-privacy-legal.md](../tech/security-privacy-legal.md), [quality.md](../tech/quality.md).

## Tasks

- [ ] **M12-01 Tier-1 languages.** fr, es, it, pt-BR, nl, pl complete; reviewers recruited (Weblate); help and packs translated.
- [ ] **M12-02 Tier-2 languages.** Drafted with glossary, marked Beta; CSL locales and fonts verified per script.
- [ ] **M12-03 RTL.** Full mirroring review in ar/he/fa; bidi content tests.
- [ ] **M12-03a Final design review.** All screens and states against the reference screens and the craft checklist, in every theme and at 200 % text size; motion and haptics reviewed on real devices.
- [ ] **M12-04 Accessibility audit.** Find someone other than the maintainer for the screen readers (D-14); manual audit against WCAG 2.2 AA with all screen readers listed, any not done reported as missing, never as passed; fix all blockers; publish an accessibility statement.
- [ ] **M12-05 Performance.** All budgets on low-end devices; memory profiling with the 300-page project; long-session test (8 h).
- [ ] **M12-06 Security review.** Subagent `security-reviewer` + manual: CSP with Trusted Types enforced, sanitizers, archive limits, Tauri capabilities, MCP guards, dependency audit, SBOM; cryptography: known-answer and reference-decryption tests green, an external review of `packages/crypto` if a free route exists.
- [ ] **M12-07 Legal and website.** Privacy policy, (if required) Impressum, licences page, third-party notices, accessibility statement; landing page and documentation site (static).
- [ ] **M12-08 What's new and versioning.** Changelog pipeline, in-app "What's new", format-version migration tests from every pre-release format.
- [ ] **M12-09 Release checklist.** Run `/release-check`; fix findings.
- [ ] **M12-10 Release.** Tag 1.0; stable deploy; desktop and mobile releases; announcement in en/de.

## Exit criteria

- Release checklist green; no open P0/P1 defects; Tier-1 languages reviewed; audit passed.
