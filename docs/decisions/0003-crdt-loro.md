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

Loro 1.20.0. Open criteria are measured in M00-10d and M00-11a.

### Load and size (M00-10)

The 300-page synthetic project (snapshot + 500 update files) opens, as a median of five runs in a freshly loaded page, in 256 ms in Chromium and 261 ms in Firefox on the laptop (limit 1.5 s), in 576 ms on the Galaxy S21 FE (Brave 158, Chromium; limit 3 s) and in 339 ms on an iPad Air (Safari, iPadOS 27.2). **Passed.** Memory after opening is the same everywhere: a 67 MB document in 78 MB of WASM memory, 116 MB once the whole document has been read; budget 400 MB. WASM 4.57 MB raw; Cloudflare sends 1.39 MB (brotli). It compiles while it streams in: on the laptop and the phone the main thread stays blocked for at most 7.7 ms, so first input does not wait. On the iPad it was blocked once for 42 ms on the first start (13 ms from the cache), and this is still to be explained. Details: `PROGRESS.md`, Spike-Ergebnisse.

### Concurrent move + edit of the same section (M00-10a): passed

The outline as [data-model.md](../tech/data-model.md) lays it out (a `LoroTree`, the section's data in its node, a trash node), with the structural commands of M01 as one commit each — creating a section is two since M00-10c, under a nursery node of its own since M00-10e, and both properties still pass 1,000 runs (`spikes/crdt/src/outline.ts`). Two fast-check properties in `spikes/crdt/src/outline.prop.test.ts`, 1,000 runs each in every test run (10,000 also passed, in 36 and 59 s), 4–6 ms per run in Node:

- *Focused:* one device moves a section to a random valid place while the other edits its title and status, and sometimes moves it too. Both devices converge, the outline is exactly the one the winning move's device saw, and the section holds exactly what the edits left.
- *Random:* 1–40 random steps on two devices (until M00-10e fast-check made at most 12 of them; see there) — commands (create, move, delete to trash, restore, insert and delete title words, set status) and one- and two-way syncs — from a random base outline of 3–12 sections, with both peer orders. Both devices converge (`toJSON` equal), every section ever created is in the tree exactly once, no node is deleted, every title holds exactly the words that were typed and that nobody deleted, and every device's words keep the order it saw them in.

Check of the checks, in a one-off run not kept in the repository: with the move written as delete + insert, the way Yjs has to move, both properties failed at once, with minimal cases: the concurrent edit of the moved section is lost, and a section created inside it on the other device disappears.

Behaviour found on the way:

- Concurrent moves of one section: one move wins whole (Lamport time, then peer ID). A move that would close a cycle is dropped.
- Deleting a section is a move to the trash, so a concurrent move can win over it: the section stays in the outline and still carries `deletedAt`. [data-model.md](../tech/data-model.md#invariants-tested-with-property-tests), invariant 6, now says that its place alone decides whether a section is deleted.
- The spike keeps Loro's default sort keys, without fractional-index jitter. Whether the app turns jitter on (Loro seeds it from the peer ID) is left to M01.

### Undo on one device (M00-10c): passed

The command layer's undo in `spikes/crdt/src/history.ts`: Loro's `UndoManager` with the configuration of [data-model.md](../tech/data-model.md#commands) (merge interval 500 ms), one undo group per command, and results that name the command undone or redone (`undone`/`redone` with the command, `nothing`, or `failed` when Loro throws; Loro 1.20 documents a throw only for container types of a newer version, so no test reaches that path), taken from `onPush` and `onPop`. One fast-check property in `spikes/crdt/src/history.prop.test.ts`, 1,000 runs in every test run (10,000 also passed, in 185 s), about 18 ms per run in Node: 1–40 random steps on one device (until M00-10e at most 12; see there) — the commands of M00-10a, undo and redo — from a random base outline, then undo to the start and redo to the end. After every step the outline and the deleted sections are exactly the state before or after the command undone or redone, the result names that command, no tree node is deleted, and every section ever created is there exactly once.

Behaviour found on the way, and what the command layer does about it:

- **Undoing "create section" deletes the node**, and with it everything another device has put into it meanwhile: its title and content, and sections created below it. Redo brings them back, but once redo is gone only the history has them. Moving the section to the trash in a commit the undo stack ignores, just before the undo, does not help: Loro still deletes it, because the move is the same peer's. (Both found in experiments before the task, not kept as tests; the one-device property cannot see them.) **So a new section is born under the trash node, in such a commit, and moved to its place in the same command** (since M00-10e under a node of its own, the nursery node; see there). The undo step is then only the move, and undo moves the section back under the node it was born under (the nursery node since M00-10e), *withdrawn*, with everything in it — a unit test shows another device's title word and section there after the undo, and M00-10e brings that section back out; redo moves it to the same place again. No command and no undo ever deletes a node. [data-model.md](../tech/data-model.md#invariants-tested-with-property-tests), invariant 6, now says so. It costs one tree operation and one commit per new section (the generator of M00-10 still creates sections in place; for its 200 sections the difference is negligible); when withdrawn sections are purged is open for M01 (M01-01). Check of the checks, in a one-off run not kept in the repository: with the section created in its place directly, the property failed at once (`node … is deleted` after create and undo).
- Within the merge interval Loro merges a commit made right after an undo group into that group, so a command without a group of its own is undone together with the command before it. Every command therefore opens its own group, and steps never merge, however fast commands follow each other. How typing in the editor merges into steps is M00-11a's question.
- A commit with an excluded origin is no undo step and leaves the redo stack as it is; a status set to the value it already has writes nothing and is no step (unit tests).
- Each step keeps the value of its first `onPush` (unit test). The step that undo or redo pushes onto the other stack has no origin; Loro pops the step it comes from just before, so the command's name travels with it.

### Undo per local peer (M00-10e): passed

One fast-check property in `spikes/crdt/src/history-peers.prop.test.ts`, 1,000 runs in every test run (10,000 also passed, in 148 s), about 15–17 ms per run in Node: two devices with an undo stack each, from a random base outline of 1–4 sections (small, so that commands often pick what the devices made themselves), 1–50 random steps — the commands of M00-10a, runs of one to four undos or redos, and one- and two-way syncs — with both peer orders. After every undo, redo and import the command layer moves sections out of withdrawn ones (below). After every step, on the device concerned:

- no node is deleted, every section the device has seen is there exactly once, no section is left inside a withdrawn one, and the trash view lists every deleted section and exactly those withdrawn ones that are no longer as they were born;
- an undo or redo changes at most one thing — one section's place (with or without the date of its deletion), title or status — of the kind of the command its result names, and only what this device's own commands touched: words it typed or deleted, sections it created, moved, deleted or restored, statuses it set. Only the device that created a section, or took it out of the trash view, withdraws it. A result of `nothing` leaves everything as it was;
- a move or status the other device set after it had seen this device's last change of it stays: undo and redo pass over it;
- at the end, after syncs both ways, both devices hold the same document.

The runs reach what the property is about: of 1,000 runs, sections were moved out of withdrawn ones in 28–41, a withdrawn section that another device had written into came up in 44–67, a later decision of the other device was in effect at an undo or redo in 121–155, and words came back twice in 10–28 (across 14 test runs); the test fails when any of them comes up in fewer than 3 of 1,000. Unit tests in `spikes/crdt/src/history-peers.test.ts` show each finding below on its own. Check of the checks, in one-off runs not kept in the repository: without moving sections out of withdrawn ones the property failed after 3 runs, and with the history reporting every step Loro pops after 21 (a move step that changed nothing); with sections born under the trash node it had failed before the nursery node existed (below).

Found on the way, and what the command layer does about it:

- **Sections another device put into a section whose creation is undone are moved out.** After every undo and redo and every import of updates the command layer moves every section it finds directly inside a withdrawn one, in one commit the undo stack ignores, to the end of the section the withdrawn one was born in, or of the nearest section up that chain of births that is in the outline, or to the top level; each section records where and with which title it was born (`born`, in the commit of its birth). They arrive both ways — with the undo, and with a sync after it — and whichever device sees them first moves them. Loro counts the move as a later decision: the device that created a moved-out section can no longer undo its creation (it can still delete it). In the spike `Outline.rescueStranded()` does the moving and the tests call it where the command layer will; `History` leaves it to its caller.
- **The trash view shows a withdrawn section that holds more than it was born with**: other words in its title or another status, because another device wrote into it before or after the undo. One as it was born holds nothing anyone would miss and stays hidden.
- **The place alone tells deleted from withdrawn.** A structural step changes a place and the date of a deletion, and Loro can apply one half without the other when the other device changed it since: a redo of "delete" after the other device restored the section moves it under the trash node without `deletedAt`. With new sections born under the trash node, as M00-10c had them, such a section counted as withdrawn and, being as it was born, vanished from the trash view as well — the property found that first. **New sections are now born under a second hidden root, the nursery node**, and undoing their creation moves them back there. A section under the trash node is deleted with or without `deletedAt`, which only dates the deletion; when one without it is purged is left to M01 (M01-01). [data-model.md](../tech/data-model.md#invariants-tested-with-property-tests), invariant 6, now says so.
- **Loro pops and reports steps that change nothing.** A step that a later commit of this device with an excluded origin has left without effect — moving out the section the step had moved in — is performed, writes nothing and is reported through `onPop`; a step whose remaining operations change nothing — deleting `deletedAt` where the other device has deleted it since — writes a no-op. Loro skips only steps that remote changes left without effect. The command layer therefore compares the versions before and after each step with `doc.diff` — 0.09 ms (median, at most 7.7 ms) after an undo in a document of about 730,000 characters with its history, in Node on the laptop — and passes over every step that changed nothing, so that the result never names a command that did nothing; Loro's events do not tell, because they report deleting an absent key as a change. A step passed over can still write a move that leaves the section where it is; when the next step moves that section's neighbour past it, the two swap places, and either can be taken for the one that moved (the property met this once in 10,000 runs and now accepts either, as long as one of them is this device's to move).
- **What the other device decided later stays.** Undo and redo pass over a move or status the other device set after it had seen this device's last change of it. A move counts only while it is in effect: Loro drops a move that would close a cycle, and the undo of the earlier local command then goes ahead.
- **Concurrent changes:** undoing a move that had won over a concurrent one puts the section back where it was before, not where the other device moved it; undoing a status that had won shows the other device's value; undoing a deletion brings the text back even where the other device deleted the same text at the same time, and when both devices undo it, it comes back twice, without the space between (`o2o2`); undoing the insertion of a word that the other device has deleted since takes away only the spaces around it. Undo reverts the local change; what that change had overwritten concurrently does not come back. Whether the editor accepts such doubled text is a question for M00-11a, which tries undo in the prose editor.
- **fast-check made far fewer steps than the properties of M00-10a and M00-10c said.** Its default size keeps an array to at most 2 × `minLength` + 10 elements, whatever `maxLength` says: with a minimum of one step those properties ran about six steps on average and never more than 12. They now ask for the full length (`size: 'max'`) and pass 1,000 runs and 10,000 — in 36 and 59 s, and in 185 s — once they wait for the next task after each run (below); [quality.md](../tech/quality.md) warns about the default.
- **A freed document stays in memory while JS handles into it live.** `free()` releases a Loro document only once every handle into it — the tree, and each node and text a read returns — has been finalized, and Node finalizes them only between tasks. The properties ran synchronously, so each kept the documents of all its runs: 3,000 runs of the M00-10c property took 876 MB of WASM memory, and at 10,000 runs the properties of M00-10a and M00-10c ran out of it (`out of WASM memory`, `unreachable`). They now wait for the next task once per run and stay at about 12 MB; [quality.md](../tech/quality.md) asks this of every property that makes Loro documents. The app returns to its event loop all the time; M01 keeps work that reads Loro in a long synchronous loop, such as a migration, in slices for the same reason.
- Undoing the move of a section out of a deleted parent threw (`TreeID … doesn't exist`) in an experiment before M00-10c, once that move was itself an undo step. No node is ever deleted now, so the case does not arise; no run of this property met a `failed` result.

### Found in experiments, for M00-10d

Found in small experiments before M00-10a, and still to be confirmed by M00-10d's property:

- Cursors: when the anchored character is deleted, `getCursorPos` resolves to its former place and returns an `update` cursor on a surviving character. After undoing a deletion, a cursor into the restored text points at its end, because the restored characters are new. Cursors handed to the undo stack through `onPush` come back transformed in `onPop`. After a shallow snapshot, cursors on deleted characters no longer resolve (Loro prints a message and returns `undefined`), while updated ones still do. `getCursor` at the end of a text returns `undefined` (M00-10d).
