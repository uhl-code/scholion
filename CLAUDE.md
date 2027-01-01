@AGENTS.md

# Claude Code

Everything in AGENTS.md applies. This part covers how Claude Code works here.

## Start of a session

1. Read `PROGRESS.md` (section "Jetzt"). Continue the task in progress or run `/next-task`.
2. At the start of a milestone run `/milestone-plan Mxx` before writing code.
3. If the maintainer only writes "weiter", that means `/next-task`.

## Working loop

- Plan tasks that touch more than three files, add a package or dependency, or change a data format before coding. Present the plan in German in a few bullets: what changes for the user, where, how it is tested, risks — and go on without waiting for approval (D-12), unless it holds a decision that is his.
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
- At the start of a cloud session (only there), `.claude/hooks/cloud-session-start.mjs` checks Node, installs the dependencies and Playwright's browsers, and reports what is missing.

## Permissions

- The maintainer does not want to be asked for permission (D-12, 2026-12-17): carry out routine work — commands, pushes to your own branches, pull requests, merges under the conditions below — without asking. What stays his is a choice, not a permission: open product decisions (D-xx), anything that costs money or creates accounts.
- Allowed without asking in `.claude/settings.json` (widened at the maintainer's request, 2026-12-17): `pnpm`, `node`, `npx`, `cargo`, `docker`, Playwright, `gh api`, the scripts in `.claude/scripts/`, nearly every local `git` command (destructive ones such as `reset --hard`, `clean`, `branch -D` included), `git push` to `claude/…` branches, global installs, the common file and text tools, `curl`, `python3`, web search and fetch. Still asked by the tool: `git push` to `main` (the Renovate exception is in `.claude/rules/github.md`) and publishing packages. A blanket `Bash` allow was refused by Claude Code's auto mode as undermining oversight; widen the list rule by rule instead. The rules in AGENTS.md ("Never") still hold where the tool no longer asks: no deleting branches or rewriting pushed history without the maintainer's okay.
- In a cloud session: commit to the session's own branch, push it, open a pull request and merge it yourself once it is done and green, without asking — under the standing approval and its conditions in `.claude/rules/github.md` ("Merging pull requests"). Never push to `main` from there, Renovate PRs under their standing approval excepted.
- Denied: force push; reading `.env` files.

## Cloud sessions

The maintainer may continue in a cloud session (Claude Code in the cloud) instead of on his laptop. Work happens in one place at a time: everything is pushed before he switches, and he pulls before he works locally again.

- **Environment** (set up once by the maintainer at claude.ai/code): network access "unrestricted", his choice (D-13, 2026-12-17). What the work needs at least, should it ever be narrowed again: "Limited" with "Allow package managers", plus `cdn.playwright.dev`, `playwright.download.prss.microsoft.com` (Playwright's browsers) and `*.uhl-code-apps.workers.dev` (beta and previews). Unrestricted access changes nothing in the app or its tests: their network guards still stop every request outside loopback; setup script `.claude/cloud-setup.sh` (Node, pnpm and Playwright's browsers in the versions the checkout pins, so Renovate's updates need no new copy; a change to the script itself is loaded into the environment again, `update_environment` shows him the change to approve). The session hook `.claude/hooks/cloud-session-start.mjs` sets the commit identity (his noreply address, unsigned — the cloud's own signing key is unknown to GitHub), installs dependencies and browsers and starts Docker; what it reports comes first in the session.
- **Checked in the cloud (2026-12-17):** `pnpm verify` and all of `pnpm e2e` (visual projects included, after the image pull) pass here. Every HTTPS request leaves through Anthropic's proxy, which presents its own certificate: `pnpm e2e:deployment` passes its header checks and Chromium (which then measures the proxy's key exchange, not the browser's), Firefox refuses the certificate, and `pnpm e2e:lighthouse` (with `SCHOLION_LIGHTHOUSE_SANDBOX=off`, the container runs as root) meets Chrome's certificate warning and would time the proxy anyway. Both are meaningful in CI only, which runs them after every deployment; read their results there instead of running them here. The dev servers start, but only this machine reaches them: the maintainer looks at a pull request's preview.
- **What differs from the laptop:** WebKit runs natively (Ubuntu), so `pnpm test:browser` and `pnpm e2e` cover all three engines; the visual projects use Docker as locally (the session hook starts the daemon; `pnpm --filter @scholion/e2e exec node support/browser-server.ts pull` once per session). The repository's `allow`, `ask` and `deny` rules and its hooks apply in a session with this one repository (Claude Code's cloud documentation, checked 2026-12-17); the maintainer runs it in Auto mode. Auto memory and the maintainer's `~/.claude` stay on his laptop: standing facts belong in `.claude/rules/`.
- **WebKit crashes at once in every test** ("The webkit page crashed while running tests", and `dmesg` shows `llvmpipe … trap invalid opcode`)? Then the container runs on a processor whose newest instructions Mesa's renderer uses but the virtual machine does not allow (seen on 2027-01-01). Put `GALLIUM_DRIVER=softpipe` in front of the command, which takes Mesa's other software renderer. Only then: it is so slow that end-to-end tests in WebKit can run into their time limit, and the next container may have a processor that needs no such help.
- **Devices:** tasks that need the phone, iPad or laptop (measurements, screen-reader and touch checklists) work through the beta, which updates when a pull request reaches `main`; pages for them stand below `/dev/` (`/dev/storage`, `/dev/gallery`).

## Talking to the maintainer

- German, short, concrete; no jargon without a one-line explanation.
- Decisions: ask with AskUserQuestion, 2–4 options, recommendation first, consequence of each in one line.
- After a task: what changed for the user, how to try it (device and steps), what comes next — in at most six lines.
- For UI work, send him the two to four most telling screenshots instead of describing them.
