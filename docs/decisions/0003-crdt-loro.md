# ADR-0003: CRDT engine — Loro

- **Status:** Proposed (confirm in M00 spike)
- **Date:** 2026-11-25
- **Related:** [../tech/data-model.md](../tech/data-model.md), [../tech/storage-sync.md](../tech/storage-sync.md), [../tech/versioning.md](../tech/versioning.md)

## Context

The canonical project state must merge conflict-free across devices and dumb file sync, keep full history (time travel for snapshots and diffs), support moving sections and blocks without losing identity, bind to ProseMirror, offer stable cursors for sentence anchors, and load a 300-page work quickly.

## Decision

Use **Loro** (`loro-crdt`, stable data format since 1.0 in October 2024; 1.x releases through 2026) with `loro-prosemirror` (0.4.x) for editor binding. Key features used: movable tree (outline), movable list (positions, steps, inbox), rich text with marks, LWW maps, version vectors and frontiers, checkout/time travel, cursors, undo manager, fork (experiments), shallow snapshots if history grows too large.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| Yjs | Most mature ecosystem, `y-prosemirror`, pure JS (small, no WASM) | No movable tree (moves = delete + insert, identity loss), history requires disabling GC, no built-in time travel |
| Automerge 3 | Solid model, good history | Weaker rich-text/ProseMirror story for this use, larger runtime |
| Own event log + Markdown files as truth | Simple, transparent | Re-inventing merge semantics; conflict copies with dumb sync |

## Consequences

- WASM size affects first load → instant-start buffer ([../tech/architecture.md](../tech/architecture.md#instant-start)).
- Binding maturity must be proven before building the editor on it.

## Verification (M00 spike)

Build a throwaway prototype and measure on a mid-range laptop and an Android phone:

| Criterion | Threshold |
|---|---|
| Load 300-page synthetic project (snapshot + 500 update files) | ≤ 1.5 s laptop, ≤ 3 s phone |
| Typing latency p95 through `loro-prosemirror` in a 20,000-word section | ≤ 16 ms |
| Concurrent move + edit of the same section on two peers | Converges, no duplicate/loss |
| Cursor stability for sentence anchors under random edits (property test) | 100 % resolvable |
| Undo across ProseMirror and structural commands | Correct per local peer |
| WASM transfer size (brotli) | Record; must not block first input |

If Loro fails a must criterion, fall back to Yjs with an explicit outline-tree move algorithm and record a new ADR.
