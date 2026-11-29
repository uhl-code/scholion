---
name: milestone-plan
description: Prepare a roadmap milestone before coding — check the previous milestone's exit criteria, read the milestone file and its specs, verify assumptions against current library docs, refine tasks, and ask the maintainer the open questions. Use at the start of a milestone ("starte M02", "Meilenstein planen").
argument-hint: "<milestone, e.g. M02>"
allowed-tools: Bash(node .claude/scripts/status.mjs)
---

# Plan milestone $ARGUMENTS

## Current state

!`node .claude/scripts/status.mjs`

## Steps

1. **Previous milestone.** Check its exit criteria against the code, tests and `PROGRESS.md`. If something is missing, list it and propose finishing it first.
2. **Read** `docs/roadmap/$ARGUMENTS-*.md` completely, every spec it links, the feature-catalog rows of its feature IDs and the relevant ADRs.
3. **Check reality.** For each library the milestone relies on, read its current documentation and changelog (versions move fast); compare with what the specs assume. Note differences as spec edits or ADR candidates.
4. **Refine the tasks** in the milestone file:
   - each task finishable and verifiable in one sitting, with a concrete *Done when*;
   - ordered by dependency, with risky unknowns first (spikes);
   - keep existing IDs; insert new tasks as `Mxx-NNa`;
   - name the tests that prove each task.
5. **Design first.** If the milestone introduces a major screen that has no reference screen yet (for example the sources library, canvas or export dialog), the first task draws it into `docs/ux/reference/index.html` with the real tokens, per `docs/ux/components.md`; show it to the maintainer before building.
6. **Questions.** Collect what only the maintainer can decide (product choices, money, names, devices, priorities) and ask in German with AskUserQuestion — 2–4 options, recommendation first, one-line consequence each. Do not ask about things the specs already settle.
7. **Write the plan** into `PROGRESS.md` under "Jetzt": goal, task order, risks, what he will be able to try at the end. Commit: `docs(roadmap): plan $ARGUMENTS`.
8. **Summarize** in German in a few lines: goal, number of tasks, main risks, the first task. Then start it with `/next-task` unless he wants to change the plan.
