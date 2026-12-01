---
name: verify
description: Verify the working tree against the definition of done before a commit or before reporting work as done — runs the verification scripts, relevant e2e tests, i18n and hygiene checks. Use before every commit and whenever asked to check or test the work.
allowed-tools: Bash(pnpm *), Bash(git status *), Bash(git diff *), Bash(node .claude/scripts/*)
---

# Verify

## Changed files

!`git status --short`

## Steps

1. **Docs-only phase** (no `package.json` yet): run `node .claude/scripts/check-docs.mjs`, fix every error, and stop here.
2. **Docs or fixtures changed:** run `node .claude/scripts/check-docs.mjs`.
3. **Main gate:** `pnpm verify` (types, lint, dependency rules, licences, unit, property and browser tests, build, budgets, formatting). Fix causes, never symptoms; never skip, weaken or delete tests to get green.
4. **User flows:** if behaviour visible to users changed, run the related e2e tests on all three viewport projects, e.g. `pnpm e2e --grep "SKZ-07"`; if a view or dialog changed, also its axe test in `e2e/a11y/` and its screens with `pnpm e2e --project 'visual-*'` (Docker; a `--grep` that matches a visual spec starts the container too). New baselines only after looking at the old and new images.
5. **Strings:** if user-visible text changed, `pnpm i18n:extract` must leave no missing German message; otherwise run `/i18n-sync`.
6. **Hygiene** in `git diff`:
   - no `.only`/`.skip`, `console.log`, `debugger`, commented-out code, or TODO without a task ID;
   - no hard-coded user-visible strings, colours or product name;
   - no new network request without opt-in and network-log entry;
   - new dependency → licence compatible, size acceptable, one-line reason in the commit body.
7. **Data formats:** if the stored format changed — `formatVersion` bumped, migration plus test, spec updated?
8. **Report** briefly: what ran, what passed, what was fixed. If something cannot be made green now, say exactly what and why, and do not commit it as done.
