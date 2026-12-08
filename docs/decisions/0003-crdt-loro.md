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

## Results so far

Loro 1.20.0. Open criteria are measured in M00-10 (phone), M00-10c, M00-10d and M00-11a.

### Load and size (M00-10)

The 300-page synthetic project (snapshot + 500 update files) opens, as a median of five runs in a freshly loaded page, in 256 ms in Chromium and 261 ms in Firefox on the laptop (limit 1.5 s), in 576 ms on the Galaxy S21 FE (Brave 158, Chromium; limit 3 s) and in 339 ms on an iPad Air (Safari, iPadOS 27.2). **Passed.** Memory after opening is the same everywhere: a 67 MB document in 78 MB of WASM memory, 116 MB once the whole document has been read; budget 400 MB. WASM 4.57 MB raw; Cloudflare sends 1.39 MB (brotli). It compiles while it streams in: on the laptop and the phone the main thread stays blocked for at most 7.7 ms, so first input does not wait. On the iPad it was blocked once for 42 ms on the first start (13 ms from the cache), and this is still to be explained. Details: `PROGRESS.md`, Spike-Ergebnisse.

### Concurrent move + edit of the same section (M00-10a): passed

The outline as [data-model.md](../tech/data-model.md) lays it out (a `LoroTree`, the section's data in its node, a trash node), with the structural commands of M01 as one commit each (`spikes/crdt/src/outline.ts`). Two fast-check properties in `spikes/crdt/src/outline.prop.test.ts`, 1,000 runs each in every test run (10,000 also passed), 2–4 ms per run in Node:

- *Focused:* one device moves a section to a random valid place while the other edits its title and status, and sometimes moves it too. Both devices converge, the outline is exactly the one the winning move's device saw, and the section holds exactly what the edits left.
- *Random:* 1–40 random steps on two devices — commands (create, move, delete to trash, restore, insert and delete title words, set status) and one- and two-way syncs — from a random base outline of 3–12 sections, with both peer orders. Both devices converge (`toJSON` equal), every section ever created is in the tree exactly once, no node is deleted, every title holds exactly the words that were typed and that nobody deleted, and every device's words keep the order it saw them in.

Check of the checks, in a one-off run not kept in the repository: with the move written as delete + insert, the way Yjs has to move, both properties failed at once, with minimal cases: the concurrent edit of the moved section is lost, and a section created inside it on the other device disappears.

Behaviour found on the way:

- Concurrent moves of one section: one move wins whole (Lamport time, then peer ID). A move that would close a cycle is dropped.
- Deleting a section is a move to the trash, so a concurrent move can win over it: the section stays in the outline and still carries `deletedAt`. [data-model.md](../tech/data-model.md#invariants-tested-with-property-tests), invariant 6, now says that its place alone decides whether a section is deleted.
- The spike keeps Loro's default sort keys, without fractional-index jitter. Whether the app turns jitter on (Loro seeds it from the peer ID) is left to M01.

### Found in experiments, for M00-10c and M00-10d

Found in small experiments before M00-10a, and still to be confirmed by those tasks' properties:

- Undoing "create section" deletes the node and everything below it, including sections that another device has put there in the meantime. They stay in the history but vanish from the outline. A node that is deleted only through its parent can be moved back out, and a commit with an origin from `excludeOriginPrefixes` does that without becoming an undo step. The command layer has to do this rescue (M00-10c).
- Undo takes back only the local peer's changes, and a collaborator's winning value stays. But undoing a deletion brings the text back even where the other device deleted the same text at the same time (M00-10c).
- Undoing the move of a section out of a deleted parent threw (`TreeID … doesn't exist`) once that move was itself an undo step. The command layer catches errors from `undo()` and reports them as a typed result (M00-10c).
- Cursors: when the anchored character is deleted, `getCursorPos` resolves to its former place and returns an `update` cursor on a surviving character. After undoing a deletion, a cursor into the restored text points at its end, because the restored characters are new. Cursors handed to the undo stack through `onPush` come back transformed in `onPop`. After a shallow snapshot, cursors on deleted characters no longer resolve (Loro prints a message and returns `undefined`), while updated ones still do. `getCursor` at the end of a text returns `undefined` (M00-10d).
