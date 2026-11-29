# ADR-0005: Platforms — PWA first, Tauri 2 desktop, mobile shell decided in M11

- **Status:** Accepted (mobile native shell: Open until M11)
- **Date:** 2026-11-25
- **Related:** [../tech/platforms-release.md](../tech/platforms-release.md), PLT-*

## Context

Linux, Windows, macOS, iPad, iPhone, Android and any browser must work well from one codebase. Users must be able to start without installing anything. Desktop users benefit from real folders (AI agents, sync tools), and the MCP server needs a local process.

## Decision

1. **PWA** is the reference product: zero-install, offline, installable everywhere, free distribution.
2. **Desktop:** Tauri 2.x shell around the same build (small binaries, system WebView, Rust plugins for files, watching, keychain, updater, MCP sidecar). Stay on 2.x until Tauri 3.0 is stable with a migration guide.
3. **Mobile native apps:** decided in M11 by a spike between Tauri 2 mobile and Capacitor; until then mobile users use the PWA.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| Electron | Mature, identical Chromium everywhere | 80–200 MB apps, higher memory, no mobile |
| Capacitor for everything | Mature mobile plugins | Desktop needs Electron anyway |
| Native apps per platform | Best platform fit | Several codebases; impossible to maintain for one maintainer |
| PWA only | Simplest | No folder access in Safari/Firefox, iOS storage rules, no MCP sidecar, no file associations |

## Consequences

- WebView differences (WebKitGTK on Linux, WKWebView on macOS/iOS, WebView2 on Windows) need CI coverage (Playwright WebKit) and manual device tests.
- iOS native builds require macOS (own Mac with admin rights or macOS CI) and the Apple Developer Program (D-05).
