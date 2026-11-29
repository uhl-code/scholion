---
name: release-check
description: Go through the release checklist for a beta or stable release and report what blocks it. Only when the maintainer asks to prepare a release.
argument-hint: "<version, e.g. 0.8.0-beta.1 or 1.0.0>"
disable-model-invocation: true
---

# Release check $ARGUMENTS

Write the results to `docs/releases/$ARGUMENTS-checklist.md` (create the folder if needed): one line per item with ✅, ❌ or ➖ (not applicable) and the evidence (command output, link, file). Never tag, publish or deploy without the maintainer's explicit OK.

## Quality

- [ ] `pnpm verify` green on the release commit.
- [ ] Nightly suites green within the last 24 hours: property tests at full run count, e2e on all browsers and viewports, export validation, performance budgets.
- [ ] No open P0/P1 defects; known issues listed in the release notes.
- [ ] Data safety: crash, corruption, compaction and multi-device convergence tests green; migrations tested from every earlier format version; a project created with the previous release opens without loss.

## Accessibility and languages

- [ ] axe clean on every view; keyboard-only flows pass; screen-reader smoke test (VoiceOver on the iPad, TalkBack on Android, Orca or NVDA on desktop) for the core journeys.
- [ ] German complete; Tier-1 languages reviewed (for 1.0); Tier-2 marked Beta; pseudo-locale screenshots without truncation; RTL review done.

## Security and privacy

- [ ] Headers and CSP verified on the deployed preview (including Trusted Types for 1.0).
- [ ] Dependency audit, licence check and SBOM generated; no new GPL/AGPL code in the bundle.
- [ ] Network log test: no request without opt-in.
- [ ] `security-reviewer` subagent run on all changes since the last release; findings fixed or accepted with reason.
- [ ] Tauri capabilities reviewed; updater keys present in CI secrets only.

## Legal and documentation

- [ ] Privacy policy, licences and third-party notices, accessibility statement current; Impressum if required (see `docs/tech/security-privacy-legal.md`).
- [ ] Changelog and in-app "What's new" written in en and de.
- [ ] Help articles match the shipped behaviour.

## Artifacts

- [ ] Version consistent in `package.json` files, `tauri.conf.json` and the web manifest.
- [ ] PWA update flow tested from the previous release on Android Chrome and iPad Safari.
- [ ] Desktop builds for Linux, Windows and macOS: signed, or unsigned with documented install steps; checksums published.
- [ ] Mobile store builds and listings, if decided (D-05, D-06).
- [ ] Sample projects open and export correctly in the release build.

## Result

Report to the maintainer in German: go or no-go, the blockers with their fix effort, and what he has to do himself (store consoles, announcement).
