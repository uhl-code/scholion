@AGENTS.md

# Claude Code

Everything in AGENTS.md applies. This part covers how Claude Code works here.

## Start of a session

1. Read `PROGRESS.md` (section "Jetzt"). Continue the task in progress or run `/next-task`.
2. At the start of a milestone run `/milestone-plan Mxx` before writing code.
3. If the maintainer only writes "weiter", that means `/next-task`.

## Working loop

- Use plan mode for tasks that touch more than three files, add a package or dependency, or change a data format. Present the plan in German in a few bullets: what changes for the user, where, how it is tested, risks.
- Implement in small steps; run `pnpm verify:fast` while working; commit when a step is green.
- The project skill `/verify` is the gate before every commit and before reporting a task as done.
- Track multi-step work with the task list; the maintainer may be away and reads it later.
- When a library behaves differently from the spec, check its current documentation before working around it, then record the finding (spec edit or `/adr`).
- Keep the context lean: delegate broad searches and independent reviews to subagents; at milestone ends write a summary into `PROGRESS.md` and suggest `/compact`.

## Skills (.claude/skills)

| Skill | When |
|---|---|
| `/next-task [ID]` | Work on the next roadmap task end to end |
| `/milestone-plan Mxx` | Prepare a milestone: read specs, refine tasks, ask questions |
| `/verify` | Before every commit and every "done" (replaces the bundled /verify) |
| `/ux-review [route]` | Before a UI task is done, or when a screen feels wrong |
| `/i18n-sync` | After adding or changing user-visible text |
| `/adr <title>` | When a decision is made or a spec is deviated from |
| `/release-check <version>` | Only when the maintainer asks to prepare a release |

## Subagents (.claude/agents)

| Agent | Use for |
|---|---|
| `spec-guardian` | Checking a finished task's diff against specs, roadmap and AGENTS.md — before every task is marked done |
| `test-engineer` | Test plans and tests: property tests, e2e across viewports, regression tests |
| `ux-reviewer` | Independent review of screenshots against the UX specs |
| `a11y-auditor` | Accessibility review of new components, dialogs and views |
| `i18n-translator` | Completing German and drafting other languages from the glossary |
| `security-reviewer` | Changes to parsing, import, storage, sync, encryption, AI interop, MCP, CSP, Tauri capabilities, dependencies |

Run independent reviews in parallel. Their reports are input for you, not orders: verify a finding before acting on it.

## Hooks (.claude/settings.json)

- After every edit, Prettier formats the file (rustfmt for `.rs`); `docs/`, `fixtures/` and `.claude/` are left untouched. Don't fight the formatter.
- When you stop, `pnpm verify:fast` runs if code changed since the last green run. If it fails you see the output once: fix the cause, or say clearly in your reply why the tree is red on purpose (for example while waiting for a decision).

## Permissions

- Allowed without asking: `pnpm`, `cargo`, Playwright, `git status/diff/log/show/add/commit/switch`, the scripts in `.claude/scripts/`.
- Ask first: `git push`, destructive git commands, global installs, anything that costs money, creates accounts or publishes.
- Denied: force push; reading `.env` files.

## Talking to the maintainer

- German, short, concrete; no jargon without a one-line explanation.
- Decisions: ask with AskUserQuestion, 2–4 options, recommendation first, consequence of each in one line.
- After a task: what changed for the user, how to try it (device and steps), what comes next — in at most six lines.
- For UI work, send him the two to four most telling screenshots instead of describing them.
