---
paths:
  - "apps/desktop/**"
---

# Desktop (Tauri) rules

Specs: [platforms-release](../../docs/tech/platforms-release.md#desktop-tauri-2x), [security-privacy-legal](../../docs/tech/security-privacy-legal.md), ADR-0005.

- Tauri 2.x. Read the current Tauri 2 documentation before using a plugin or API; do not rely on memory of Tauri 1.
- Keep logic in the TypeScript packages; Rust is platform glue only (file watching, dialogs, deep links, updater, sidecars).
- Capabilities are minimal and per window; file-system scopes cover only folders the user chose; no general shell execution. External URLs open only after a user action.
- The webview CSP matches the web app's CSP plus what Tauri requires; no remote content in the webview.
- The HTTP plugin is the only way to reach user-defined hosts (WebDAV, own servers), each request logged in the network log.
- Rust: `cargo fmt`, `cargo clippy -- -D warnings`, no `unsafe`, errors mapped to typed results for the frontend.
- Updater artifacts are signed; signing keys never enter the repository or the logs.
- Test on Linux locally (WebKitGTK); Windows and macOS through CI runners.
