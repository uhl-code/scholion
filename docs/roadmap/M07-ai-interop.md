# M07 — AI interop → public beta

**Goal:** use any AI on the work without paid integration, with every change reviewed and labelled; then open the public beta.

**Feature IDs:** AI-01…06, VER-08 (ai origin), VER-09, ENC-06.

**Specs:** [ai-interop.md](../tech/ai-interop.md), [vault-format.md](../tech/vault-format.md#agent-instructions-file-agentsmd--template).

## Tasks

- [ ] **M07-01 Pack builder.** Scope, layers, sources list, excerpts option, size estimate, pack marker with base frontiers, localized headings.
- [ ] **M07-02 Role presets.** All roles in en/de (others via i18n process); own request field; think-first field (AI-06).
- [ ] **M07-03 Copy/download UI.** Panel, Mod+Shift+C, clipboard and `.md` download; aiLog entry.
- [ ] **M07-04 Answer detection.** Paste and file-drop detection of pack markers and change blocks; plain text otherwise.
- [ ] **M07-05 Change protocol parser.** zod schemas, repair path, per-op validation, conflicts, ignored ops with reasons.
- [ ] **M07-06 Markdown round trip.** Rewrite/insert/delete/move derivation per spec; missing blocks never deleted.
- [ ] **M07-07 Three-way merge.** Word-level diff3 with clean/conflict classification; property tests.
- [ ] **M07-08 Review dialog.** Assessment panel, grouped changes, accept/edit/reject, accept all clean, conflicts, save assessment as note; snapshot before apply; one undo step; origin `ai`.
- [ ] **M07-09 Pending change sets.** Persisted; sidebar entry; resume review later.
- [ ] **M07-10 Vault AGENTS.md and README.** Localized templates generated into archives (and folders in M08).
- [ ] **M07-11 Disclosure.** Statement generator from aiLog and provenance, editable, en/de templates.
- [ ] **M07-12 Fixtures.** Recorded answers from several chat AIs for every role on the samples (including malformed ones); parser/merge tests.
- [ ] **M07-12a AI packs from encrypted projects (ENC-06).** Notice once per session and project before a pack leaves the encrypted project; the AI log records it.
- [ ] **M07-12b Design polish before the beta.** Every screen against its [reference screen](../ux/reference/index.html) and the craft checklist of [design-system.md](../ux/design-system.md#craft-checklist) on phone, tablet and desktop, light and dark; `ux-reviewer` and `a11y-auditor` subagents; fix all blockers and "should" findings.
- [ ] **M07-13 Beta readiness.** Usability test round 1; privacy policy (what the app keeps on the device included, [security-privacy-legal.md](../tech/security-privacy-legal.md)) and website basics; name decision D-01 and the final domain on Cloudflare before any user stores data (D-04); the public build has neither the pseudo-locales nor the pages below `/dev/`, whose rules leave `_redirects` and `_headers` as well (`SCHOLION_TEST_AIDS=off`, [platforms-release.md](../tech/platforms-release.md#test-aids)); beta announcement text; feedback channel (issues/e-mail).

## Demo script

1. Copy a section of the law sample with "Gutachtenstil check"; paste into a free chat AI; paste the answer back; accept two changes, edit one, reject the rest; see origin markers.
2. Do the same with "Devil's advocate" on the science sample; accept a new contra argument into the dispute.
3. Generate the AI-use statement.

## Exit criteria

- Parser handles the whole recorded corpus without crash or silent loss; usability round 1 meets targets; beta published.
