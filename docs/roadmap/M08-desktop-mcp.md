# M08 — Desktop app, folder projects and MCP

**Goal:** native desktop apps with real project folders that AI agents and other tools can use safely; a local MCP server.

**Feature IDs:** PLT-02, PLT-05 (desktop), PLT-06, STO-02 (fsa, tauri), AI-07, AI-08, SRC-05 (Better BibTeX watch, local API), ENC-07 (keychain), APP-18.

**Specs:** [platforms-release.md](../tech/platforms-release.md#desktop-tauri-2x), [vault-format.md](../tech/vault-format.md), [ai-interop.md](../tech/ai-interop.md#c-mcp-server-ai-07).

## Tasks

- [ ] **M08-01 Tauri shell.** App around the web build; capabilities, CSP, menus, single instance, window state, deep links, file association `.scholion`.
- [ ] **M08-02 Folder projects (desktop).** Tauri adapter, held to the [contract](../tech/storage-sync.md#what-every-adapter-promises) with tests of its own for symbolic links and a root that has gone; open/create project folders; default location; scope persistence.
- [ ] **M08-03 Folder projects (web).** File System Access adapter for Chromium browsers with permission flows; graceful absence elsewhere.
- [ ] **M08-04 Mirror writer.** Deterministic generation for folder projects, signatures, device mirror maps, atomic writes, "only on this device" option.
- [ ] **M08-05 External edit detection.** Native watcher / polling, generated-file recognition, conflict-copy patterns, three-way merge into change sets; deleted and new files as proposals.
- [ ] **M08-06 MCP server.** `apps/mcp` with tools/resources/prompts per spec, modes, path guards, Loro in Node, change files and apply-mode peer.
- [ ] **M08-07 MCP distribution.** npm package, single-file binary sidecar in the desktop app, `.mcpb` bundle; settings UI to enable and show client setup snippets (Claude Desktop, Claude Code, Gemini CLI).
- [ ] **M08-08 Zotero desktop.** Better BibTeX auto-export watching; optional local API import.
- [ ] **M08-09 Updater and signing.** Signed updates; Windows signing route chosen (SignPath application or alternative); macOS builds unsigned with documented install steps (D-05: no Apple Developer Program for now); Linux packages and Flatpak manifest.
- [ ] **M08-10 Desktop CI.** Build matrix and release artifacts on tags.
- [ ] **M08-11 Tests.** External-edit merge tests (editor, AI agent fixtures), MCP integration tests with the SDK client, path-escape tests, desktop smoke tests on Linux/Windows/macOS runners.
- [ ] **M08-11a Global quick capture (APP-18).** System-wide shortcut (configurable) opens a small capture window that saves into a chosen project's inbox; works while the app is in the background.
- [ ] **M08-12 Encrypted projects on desktop (ENC-07).** Encrypted folder projects; unlock through the OS keychain as an option; MCP access to encrypted projects only through the running, unlocked app over an authenticated local channel, granted per project and session, while the user is usually in another program: so the desktop app's window has to go on writing in the background, which `joinProject` stops in a browser ([storage-sync.md](../tech/storage-sync.md#one-window-writes)); opt-in plain mirror in a local, non-synced folder with warning. *Done when:* the byte scan finds no plaintext in the folder, and MCP calls on a locked project are refused.

## Demo script

1. Install the Linux app; open the law sample as a folder in `~/Documents/Scholion`.
2. Let Claude Code or Gemini CLI edit a section file following AGENTS.md; Scholion shows proposed changes; review them.
3. Connect the MCP server in Claude Desktop or Gemini CLI; ask it to review a section and propose changes; review in the app.
4. Change a reference in Zotero; the Better BibTeX export updates the library.

## Exit criteria

- External edits never apply silently and never lose data; MCP cannot leave its folders; desktop beta artifacts published.
