# ADR-0006: CRDT as source of truth, Markdown/YAML mirror for people and AI

- **Status:** Accepted
- **Date:** 2026-11-25
- **Related:** [../tech/vault-format.md](../tech/vault-format.md), AI-01, AI-08, SYN-01

## Context

Two requirements pull in different directions: (a) safe merging, full history and sentence-level versioning across devices; (b) any AI or editor should be able to read and edit the work as plain files without special integration.

## Decision

- The canonical state is the Loro document stored as append-only, per-device update files and snapshots in `.scholion/`.
- A deterministic **mirror** (Scholion Markdown, YAML, CSL-JSON, JSON Canvas) is generated for folder-based projects and archives.
- Edits to the mirror by other programs are detected and become **change sets** reviewed by the user, using a three-way merge against the state the file was generated from.
- Attachments (PDFs, images) are plain files referenced by hash.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| Markdown files as source of truth | Maximal transparency, Git- and Obsidian-native | Sync conflicts with dumb file sync, sentence history needs a separate fragile store, structured objects awkward |
| CRDT only, no mirror | Simplest technically | AI tools and humans cannot read or edit the work outside the app |

## Consequences

- The mirror generator and parser are core infrastructure with golden and property tests.
- External edits never apply silently; users review them like AI proposals.
- Encrypted projects cannot expose a plain mirror in synced folders.
