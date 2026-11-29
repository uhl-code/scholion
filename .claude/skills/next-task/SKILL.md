---
name: next-task
description: Work on the next open roadmap task (or a given task ID) end to end — plan, tests, implementation, verification, PROGRESS.md, checkbox, commit. Use when the maintainer says "weiter", "nächste Aufgabe", "next task" or names a task ID such as M01-06.
argument-hint: "[task ID, e.g. M01-06]"
allowed-tools: Bash(node .claude/scripts/status.mjs)
---

# Next task

## Current state

!`node .claude/scripts/status.mjs`

## Steps

1. **Choose.** Task `$ARGUMENTS` if given, otherwise the first open task of the current milestone above. If it depends on an unfinished task, do that one first and say so. If the milestone has not been planned yet (no plan under "Jetzt" in PROGRESS.md), run `/milestone-plan` first.
2. **Understand.** Read the task line and its *Done when*, the acceptance criteria of its feature IDs in `docs/product/feature-catalog.md`, every spec section the milestone links for this behaviour, and the existing code you will touch.
3. **Size.** More than about 400 changed lines or several packages? Split it into `Mxx-NNa`, `Mxx-NNb` … in the milestone file first, then continue with the first part.
4. **Plan.** For anything beyond a small change, use plan mode and show the plan in German: what changes for the user, files, tests, risks. Ask only about decisions that belong to the maintainer (AskUserQuestion, recommendation first).
5. **Test first where it helps.** Acceptance tests named after feature IDs; property tests for invariants; e2e for user flows on phone, tablet and desktop. For larger test work, brief the `test-engineer` subagent.
6. **Implement** in small steps. Run `pnpm verify:fast` as you go and fix failures at their cause.
7. **Review.**
   - UI changed → `/ux-review` (screenshots, both themes, de and pseudo-locales).
   - Strings changed → `/i18n-sync`.
   - Spec deviated → `/adr` or a spec edit.
   - Parsing, import, storage, sync, crypto, AI interop, MCP, CSP, Tauri or new dependencies touched → `security-reviewer` subagent.
   - Always → `spec-guardian` subagent with the task ID; resolve every gap it confirms.
8. **Verify.** `/verify` must pass.
9. **Record.** Update `PROGRESS.md` ("Jetzt" and a log line), tick the checkbox in the milestone file, commit: `type(scope): summary (Mxx-NN, FEATURE-IDS)`.
10. **Report** to the maintainer in German, at most six lines: what is new for the user, how to try it (device, steps, URL), anything he must decide, the next task.
