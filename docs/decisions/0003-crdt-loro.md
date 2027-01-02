# ADR-0003: CRDT engine — Loro

- **Status:** Accepted (M00-11j); the editor's binding is our own, [ADR-0004](0004-editor-prosemirror.md)
- **Date:** proposed 2026-11-25, accepted 2027-01-01
- **Related:** [../tech/data-model.md](../tech/data-model.md), [../tech/storage-sync.md](../tech/storage-sync.md), [../tech/versioning.md](../tech/versioning.md)
- **The spikes' code** (`spikes/crdt/` and the other paths below `spikes/` named here) left the project with M00-16; commit `38b692e` on `main` has it

## Context

The canonical project state must merge conflict-free across devices and dumb file sync, keep full history (time travel for snapshots and diffs), support moving sections and blocks without losing identity, bind to ProseMirror, offer stable cursors for sentence anchors, and load a 300-page work quickly.

## Decision

Use **Loro** (`loro-crdt`, stable data format since 1.0 in October 2024; 1.x releases through 2026). Key features used: movable tree (outline, sketch blocks), movable list (positions, steps, inbox), rich text with marks (prose), LWW maps, version vectors and frontiers, checkout/time travel, cursors, undo manager, fork (experiments), shallow snapshots if history grows too large.

Settled in M00-11j, 2027-01-01, by the maintainer for the binding and from the measurements for the rest:

- **Loro stays; Yjs is not needed.** Every criterion below is met or, for typing, replaced by one that measures our share.
- **The editor is bound to Loro by our own code,** not by `loro-prosemirror` as proposed: [ADR-0004](0004-editor-prosemirror.md#decided-in-m00-11j).
- **A project opens from its snapshot, then from its update files one by one, in slices, before the author edits** ([why](#importing-updates-m00-11n-one-by-one-not-in-one-batch)). No worker for now; M09-02 measures on the phone what arrives while the author types.
- **Typing is limited by what the editor adds:** at most 8 ms per character more than a plain element with the same text in the same run ([why](#a-criterion-for-typing-latency-m00-11n)). On the CI machine that enforces it, our binding added 4.6 ms in both nightly runs that measured it (2026-12-31 and 2027-01-01), `loro-prosemirror` 6.9 and 8.8 ms, ProseMirror alone 2.4 to 3.0 ms.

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

| Criterion | Threshold | Result |
|---|---|---|
| Load 300-page synthetic project (snapshot + 500 update files) | ≤ 1.5 s laptop, ≤ 3 s phone | 0.26 s, 0.58 s (M00-10) |
| Typing latency p95 through `loro-prosemirror` in a 20,000-word section | ≤ 16 ms | Missed, by the browser alone, too (M00-11e). Replaced by the limit above, which our binding keeps |
| Concurrent move + edit of the same section on two peers | Converges, no duplicate/loss | Passed (M00-10a) |
| Cursor stability for sentence anchors under random edits (property test) | 100 % resolvable | Passed, under five rules for the command layer (M00-10d) |
| Undo across ProseMirror and structural commands | Correct per local peer | Passed: Loro alone (M00-10c, M00-10e), the prose and the sketch with our binding (M00-11k, M00-11l). One undo stack over both is M02-01's to test |
| WASM transfer size (brotli) | Record; must not block first input | 0.84 MB at the highest level with 1.21.4 (0.81 with 1.21.2, 1.06 with 1.20); compiles while it streams in (M00-10) |

Had Loro failed a must criterion, the fallback was Yjs with an explicit outline-tree move algorithm, and a new ADR.

## Results so far

Loro 1.20.0 unless a section says otherwise, and Yjs 13.6.33 as the baseline (M00-10b, M00-10f); what 1.21.2, in use from 2026-12-22, changes is in [its own section](#loro-1212-less-memory-somewhat-slower-to-open), and so are [1.21.3](#loro-1213-undo-passes-over-covered-marks), in use since 2026-12-30, and [1.21.4](#loro-1214-the-version-the-app-starts-with-m01-01), with which the app starts. Typing latency is measured in M00-11a (below) for a throttled Chromium and in M00-11e on the devices; undo across ProseMirror and structural commands is M00-11f's.

### Load and size (M00-10)

The 300-page synthetic project (snapshot + 500 update files) opens, as a median of five runs in a freshly loaded page, in 256 ms in Chromium and 261 ms in Firefox on the laptop (limit 1.5 s), in 576 ms on the Galaxy S21 FE (Brave 158, Chromium; limit 3 s) and in 339 ms on an iPad Air (Safari, iPadOS 27.2). **Passed.** Memory after opening is the same everywhere: a 67 MB document in 78 MB of WASM memory, 116 MB once the whole document has been read; budget 400 MB. WASM 4.57 MB raw; Cloudflare sends 1.39 MB (brotli). It compiles while it streams in: on the laptop and the phone the main thread stays blocked for at most 7.7 ms, so first input does not wait. On the iPad it was blocked once for 42 ms on the first start (13 ms from the cache), which did not come back with Loro 1.21.3, whose WebAssembly is 2.5 MB (M00-11i: 3.1 ms at most; the cause was not found, [ADR-0004](0004-editor-prosemirror.md#spike-results-m00-11i-input-on-the-devices)). Details: `PROGRESS.md`, Spike-Ergebnisse.

### Loro 1.21.2: less memory, somewhat slower to open

Raised on 2026-12-22 with the maintainer's agreement, to 1.21.1 and, once it was three days old, to 1.21.2. Since 1.21.0 Loro builds its WebAssembly for size and keeps text, history and snapshots packed until they are read.

**Opening.** The 300-page project of M00-10, loaded by the spike's `load.ts` in Node on the cloud machine (x86_64, 4 cores), twelve fresh processes for each version in changing order, four opens in each; medians, the middle half in brackets. The first open is what a fresh page does:

| 300 pages, Node, cloud machine | 1.20.0 | 1.21.1 | 1.21.2 |
|---|---|---|---|
| Open, the first time | 506 ms (487–580) | 645 ms (585–764) | 590 ms (585–670) |
| of it: snapshot, 500 updates, first section | 26, 423, 21 ms | 84, 480, 42 ms | 76, 446, 38 ms |
| Open again in the same process | 359 ms (329–441) | 428 ms (404–451) | 410 ms (399–430) |
| Whole document as JSON, the first time | 597 ms (573–690) | 670 ms (632–722) | 731 ms (704–792) |

So the first open takes about a sixth longer with 1.21.2 than with 1.20.0, and most of what is added is spent reading the snapshot, not the updates. The lab page in Chromium and Firefox shows the same direction, but its numbers for one version differ by up to half between rounds on that machine, too much for a percentage.

**Memory and size**, from the lab page, the same in every round:

| 300 pages | 1.20.0 | 1.21.1 | 1.21.2 |
|---|---|---|---|
| WebAssembly memory after opening (the document's part) | 78 (67) MB | 47 (34) MB | 45 (32) MB |
| WebAssembly memory after reading the whole document | 116 MB | 47 MB | 45 MB |
| WebAssembly file; gzip, brotli at their highest level | 4.57; 1.53, 1.06 MB | 2.41; 1.00, 0.80 MB | 2.46; 1.02, 0.81 MB |

**Typing** does not change measurably: the lab page `prose/` of M00-11a (20,000 words, Chromium, 4× throttling, 80 characters by script at three places, four rounds in changing order) gives a median of 13.7 ms with 1.21.2 and 15.4 ms with 1.20.0, p95 19.6 and 24.5 ms; without Loro, in the same runs, 6.8 and 7.0 ms.

**The load criterion still holds** where it was measured, with a wide margin: a sixth more on 256 ms (laptop) and 576 ms (Galaxy S21 FE) stays far below 1.5 s and 3 s. The devices were not measured again. The memory saved, about 40 % after opening and 60 % once everything has been read, counts most on phones, where the browser closes a tab that takes too much.

**Files.** All three versions read what the others write: random documents edited on two devices (text with characters outside the BMP, map, movable list, tree; 60 for each of the nine combinations), exported as a snapshot, as a shallow snapshot and as updates. The only difference is the same in every version: a container that was read but never written to is in a snapshot as an empty one and not in the updates.

**What else changes for the findings below:** `getCursorPos` no longer panics in a shallow snapshot (M00-10d, rule 4). The misplaced cursor (rule 3) and the commit on resolving a dead cursor (rule 5) are as they were. **The panic in undo is rarer in 1.21.2, not gone:** the recorded case passes, but it panics again, at the same line, when the author types one letter more before the first undo; its changelog does not mention a fix. Random variations of the recorded case met it in 11 of 3,908 runs with 1.21.2 and in 17 of 58 with 1.21.1. The unit test and the editor's test hold the new case. One WebAssembly instance survives about 300 such panics before it fails as a whole, so opening the document again in the same instance stays right.

### Loro 1.21.3: undo passes over covered marks

Raised on 2026-12-30 with the maintainer's agreement. Its undo leaves other marks, other ranges and the other device's later formatting alone and writes nothing where a mark changes nothing. Undoing a mark that an equal mark of the other device covers therefore no longer counts as a step: undo goes on to the change before it, and redo leads back the same way (unit test). `UndoManager.undo()` returns `false` for such a step although steps are left, so the command layer keeps following `onPop` and not this result.

**Order of callbacks.** For local edits `onPush` now runs before the subscriptions of containers and of the document. The command layer hands over cursors it made before the command, so nothing changes for it; an editor that wants its selection in a step takes it before the commit (M01-02b).

**Opening is as fast as before.** The same measurement as above, on the same kind of machine: 455 ms (447–463) with 1.21.3 and 446 ms (441–465) with 1.21.2, twelve fresh processes each in changing order. Both versions write files of the same size for the 300-page project and open each other's. The WebAssembly file has 2.50 instead of 2.46 MB (gzip 1.04, brotli 0.83 MB). Memory and typing were not measured again.

**The findings below stand:** the panic in undo, the misplaced cursor (rule 3) and the commit on resolving a dead cursor (rule 5) are in 1.21.3 as in 1.21.2 (unit tests).

### Loro 1.21.4: the version the app starts with (M01-01)

In `packages/core` since 2027-01-02. All tests of the spikes ran once more with it, in Node: the 56 unit tests and 5 properties of the document, the 209 unit tests and 7 properties of the editor (300 runs each, those of the document at their own number). All pass, and those that hold the open faults pass because the faults are still there: **the panic in undo, the misplaced cursor (rule 3) and the commit on resolving a dead cursor (rule 5).** They are now tests of their own in `packages/core/src/document/loro-faults.test.ts`, without the spikes' anchors and history; one that fails after an update says that its rule can go.

**Opening is as fast as before:** 455 ms (438–487) with 1.21.4 and 464 ms (435–481) with 1.21.3, twelve fresh processes each in changing order, with the same 300-page project in files of the same size. Both versions open each other's. The WebAssembly file has 2.54 instead of 2.50 MB (gzip 1.06, brotli 0.84 MB).

**Found while checking what another device may write:**

- **A value nested too deeply breaks the whole WebAssembly instance, not only its document.** Lists in lists work to a depth of 9,300. At 9,600 the stack of the WebAssembly overflows (`memory access out of bounds`), and after that not even a new, empty document can be made. So reopening the document in the same instance, which is right after a panic (M00-11f), does not help here. Nor can the module be initialised a second time: `initSync` and the default export of `loro-crdt/web` return at once when it was loaded before. So the page, or the worker, has to load anew (M01-02b). Writing such a value already fails in Loro, so only a forged file can hold one. Reading one does no harm in Node: a forged update file with a value nested 1,000,000 deep was imported, read and exported (2027-01-02, M01-03d); M01-03e tries that in the browsers.
- **A forged state in a snapshot makes Loro panic, or break as a whole, depending on how it is read** (M01-03d). Loro decodes the state of a container when somebody asks for it. With one byte of the state changed and all checksums computed anew, in 1,500 tries: read field by field, about 400 panics, and after 1,280 tries the WebAssembly was broken for good (`memory access out of bounds`), also because the browser clears away the broken documents and Loro fails once more over that, outside of every call. Read once as a whole first (`toJSON`), with no container asked for before the import (`getTree` is enough to ask): no panic in 12,000 tries, only errors that say that the state cannot be read. So `ProjectLoader` sets up the trees after the import and reads the whole document once.
- **Loro never compares the state of a snapshot with its history.** A snapshot with the history of one project and the state of another opens as the other, and exports the history of the first. Detaching the document before the import (`detach`, then `checkoutToLatest`) makes Loro compute the state from the history: 3,000 forged states changed nothing then. A detached document takes in some forged updates that an attached one refuses (9 of 1,500 with one byte changed), and `checkoutToLatest` throws then; so the loader calls it right after the first file, not at the end.
- **Loro's own checksum leaves twelve bytes out,** the empty ones at the start of every export. Any other changed bit is refused (property); the data files have a checksum of their own over everything ([storage-sync.md](../tech/storage-sync.md#canonical-data-files)).
- Taking a field out of a map that does not have it writes a change all the same, so `packages/core` looks first.

### Yjs baseline (M00-10b): writer, files and sizes

The same project written with Yjs 13.6.33 (`spikes/crdt/src/yjs/`). A mirror writes every local commit of each device's Loro document into a Yjs document of the same device — one commit one transaction, a new Loro peer per session a new Yjs client — so the generator of M00-10 and its Loro numbers stay as they were. The Yjs document is laid out as a Yjs app would lay it out: ProseMirror documents as y-prosemirror stores them (`Y.XmlFragment`, a `Y.XmlElement` per node, a `Y.XmlText` per run of text, marks as formatting); the outline as a map of section records with a parent reference and an order key (Loro's fractional index), a move writing a copy of the record over the old one; the inbox as an array, a move as delete + insert of a copy; sentence anchors as relative positions; the version in a daily snapshot record as `Y.encodeSnapshot`, as y-prosemirror's version history stores it; garbage collection off. Files: a state file at the fork (update format 1, as y-indexeddb and y-websocket write it) and, for each Loro update file, the Yjs updates of the same batch merged into one. A loader opens them in the phases of Loro's, the updates in one transaction as y-indexeddb applies them. Browser tests (`spikes/crdt/src/yjs/*.browser.test.ts`) prove, case by case and on a 10-page project, that each device's Yjs document holds what its Loro document holds — marks, outline and anchors included — that the Yjs files open in any order to the merged state (since M00-10f the loader sorts the update files, and the test also merges them unsorted), and that after merging both CRDTs hold the same characters. The anchors of deleted sentences are left out of the comparison, because the two CRDTs may resolve them to different former places (below). The 300-page numbers below come from one run of these tests with `SMALL` set to `{ ...GENERATE_DEFAULTS, yjs: true }`, the sizes from the `stats` of both projects.

| 300 pages | Loro 1.20.0 | Yjs 13.6.33 |
|---|---|---|
| Snapshot / state file | 7.26 MB | 9.18 MB (update format 2: 8.49 MB) |
| of it, the versions of 257 daily snapshot records | frontiers, a few bytes each | 2.35 MB: each Yjs snapshot carries the document's whole delete set |
| 500 update files | 318 KB, largest 2.1 KB | 291 KB, largest 2.2 KB |
| Compacted | 7.54 MB | 9.46 MB (format 2: 8.73 MB) |

A first impression of opening, not yet in the lab: in Vitest's Chromium on the laptop, in the page that generated the project, the Yjs files open in 270–336 ms (three runs: state file 238–303 ms, the 500 updates 11–17 ms, outline and first section 1–2 ms) and the compacted state in 248 ms, against Loro's 256 ms in the lab (snapshot 4 ms, updates 162 ms). Loro decodes its snapshot only as it is read — reading the whole document took 252 ms more — while Yjs integrates every item of the state file before the first screen. Load time, memory and transfer size in a fresh page on the laptop and the phone follow in M00-10f.

### Yjs in the lab (M00-10f)

The lab page `crdt-load/?crdt=yjs` follows the Loro page step by step: it generates the project (with Loro and the mirror), stores the Yjs files in the origin private file system, reloads itself and opens them five times in a fresh page that loads Yjs alone, from `@scholion/spike-crdt/yjs`. A browser test in all three engines loads that page in a frame of its own and proves that it fetches no file of Loro (check of the check, in a one-off run not kept in the repository: made to load Loro, the test fails); in the built lab on the cloud machine the page fetched five chunks of 30 KB and no file of Loro either. Both pages now also measure the page's memory after a garbage collection (`performance.measureUserAgentSpecificMemory`, Chrome only, not its headless shell), which counts JavaScript and not WebAssembly memory: Loro's document is in the WebAssembly row beside it. First numbers from the cloud machine (x86_64, 4 cores; Playwright without a window, Chromium 160 and Firefox 162; the built lab served by `vite preview`, gzip), both CRDTs on the same machine, medians of five runs; the laptop and the Galaxy S21 FE follow below (M00-10g):

| 300 pages, cloud machine | Loro 1.20.0 | Yjs 13.6.33 |
|---|---|---|
| Open, Chromium / Firefox | 414 / 405 ms | 401 / 493 ms |
| of it: snapshot or state file, then 500 updates (Chromium) | 9 ms, 230 ms | 212 ms, 10 ms |
| The compacted file alone | 30 / 30 ms | 239 / 339 ms |
| The whole document read after opening | 336 / 381 ms (`toJSON`) | 125 / 112 ms (`yjsShape`) |
| Memory with the project open (Chromium) | 78 MB WebAssembly + 11 MB JavaScript | 48 MB JavaScript |
| First start: transferred | 1.56 MB (WebAssembly 1.55 MB) | 30 KB in 5 files |
| First start: time, longest block of the main thread (Chromium / Firefox) | 197 / 277 ms, 12 / 19 ms | 24 / 44 ms, 4 / 21 ms |

On this machine Yjs opens the 300-page project about as fast as Loro, with less memory and a fiftieth of the download, but it integrates the whole state file before the first screen, so a compacted file opens eight to eleven times slower than Loro's, which decodes only what is read. Loro's must criteria are unaffected.

Found: **Yjs's load time depends on the order of the update files.** Yjs parks an update that arrives before the changes it builds on and tries the parked ones again after every later update. On the 300-page project in Chromium the 500 updates took 10–18 ms in the order they were written, 2.1–2.4 s reversed or shuffled, 1.0 s sorted by file name as text, and 1.1 s in the order Chromium lists the origin private file system (Firefox happened to list them in nearly the written order). Loro imports them as one batch in any order (230–250 ms). The Yjs loader therefore applies the updates by the counter in their file names, as a Yjs app reading a sync folder would have to (11 ms; `spikes/crdt/src/yjs/load.ts`, a browser test checks the order it applies); a device that writes much more often than the other could still pay for parked updates.

Found on the way:

- **Per device the mirror is exact**, in the 300-page project too: content, marks, the outline and every active sentence's anchor are equal. Only the anchors of 18 of 772 deleted sentences resolve elsewhere: where new text was typed into the gap their deleted first character left, Yjs places the dead anchor before that text and Loro after it. Both are a former place; the ledger re-anchors dead anchors anyway (M00-10d).
- **After merging**, 471 of 472 root containers are equal. In one ProseMirror document, where both devices typed at the same place at once, Yjs orders the concurrent words differently, and a word Loro keeps in italics is not italic in Yjs (770 marked runs against 768). The characters are the same everywhere.
- Moving with Yjs loses identity: M00-10a's check of the checks showed what that costs in the outline (a concurrent edit of the moved section lost, a section created inside it gone).

### Yjs on the devices (M00-10g)

The maintainer ran both lab pages on build `b2f6c1a` on 2026-12-21: on the laptop (Acer Aspire 3, Linux, x86_64) in Brave 159 and Firefox 162, and on the Galaxy S21 FE (Android 16) in Brave 159. Brave is Chromium 159, not Chrome; both CRDTs were measured in the same browser on each device, so the comparison holds, and M00-10's Loro numbers from Chrome on the phone (0.58 s to open) match these (0.55 s). Every run ended in the same state for both CRDTs (`sameState`). Loro · Yjs, medians of five runs (the compacted file of three), p95 in parentheses:

| 300 pages | Laptop, Brave | Laptop, Firefox | Galaxy S21 FE, Brave |
|---|---|---|---|
| Open | 439 (567) · 532 (692) ms | 461 (588) · 543 (569) ms | 548 (634) · 498 (546) ms |
| of it: reading the files | 123 · 104 ms | 122 · 154 ms | 240 · 239 ms |
| of it: snapshot or state file | 7 · 403 ms | 9 · 329 ms | 5 · 221 ms |
| of it: the 500 updates | 279 · 31 ms | 310 · 15 ms | 275 · 13 ms |
| The compacted file alone | 26 · 436 ms | 39 · 368 ms | 21 · 238 ms |
| The whole document read after opening | 566 · 125 ms | 465 · 89 ms | 474 · 124 ms |
| Memory with the project open, after a garbage collection | 78 MB WebAssembly + 11 MB JavaScript · 48 MB JavaScript | 78 MB WebAssembly · not measurable | 78 MB WebAssembly + 10 MB JavaScript · 47 MB JavaScript |
| First start with an empty cache: time, longest block of the main thread | 1,192 ms, 6 ms · 333 ms, 5 ms | 448 ms, 8 ms · 76 ms, 5 ms | 452 ms, 7 ms · 78 ms, 3 ms |

First start transferred 1.42 MB for Loro, the WebAssembly 1.39 MB of it (Cloudflare's compression; 1.56 MB under `vite preview`'s gzip), and 29–33 KB in five files for Yjs. On the laptop in Brave the WebAssembly took 561 ms to arrive, which makes that first start the slowest; in the reloaded page, with the file in the browser's cache, Loro started in 334 ms there and in 232 ms on the phone (Firefox fetched it again). Loro's WebAssembly memory grew to 116 MB once the whole document had been read.

On the devices the picture of the cloud machine holds. Both open the 300-page project in about half a second, far inside the 3 s of the budget — Yjs a little faster on the phone, Loro on the laptop. Loro opens a compacted file 9 to 17 times faster, because it decodes only what is read; Yjs reads the whole document four to five times faster afterwards, needs about half the memory (48 against 89 MB) and a fortieth of the first download. Neither blocks the main thread for more than 9 ms at a time while it starts. Nothing here argues for falling back to Yjs: Loro's must criteria hold on the reference phone; its costs are memory and the 1.4 MB of WebAssembly on the first start.

### Concurrent move + edit of the same section (M00-10a): passed

The outline as [data-model.md](../tech/data-model.md) lays it out (a `LoroTree`, the section's data in its node, a trash node), with the structural commands of M01 as one commit each — creating a section is two since M00-10c, under a nursery node of its own since M00-10e, and both properties still pass 1,000 runs (`spikes/crdt/src/outline.ts`). Two fast-check properties in `spikes/crdt/src/outline.prop.test.ts`, 1,000 runs each in every test run (10,000 also passed, in 36 and 59 s), 4–6 ms per run in Node:

- *Focused:* one device moves a section to a random valid place while the other edits its title and status, and sometimes moves it too. Both devices converge, the outline is exactly the one the winning move's device saw, and the section holds exactly what the edits left.
- *Random:* 1–40 random steps on two devices (until M00-10e fast-check made at most 12 of them; see there) — commands (create, move, delete to trash, restore, insert and delete title words, set status) and one- and two-way syncs — from a random base outline of 3–12 sections, with both peer orders. Both devices converge (`toJSON` equal), every section ever created is in the tree exactly once, no node is deleted, every title holds exactly the words that were typed and that nobody deleted, and every device's words keep the order it saw them in.

Check of the checks, in a one-off run not kept in the repository: with the move written as delete + insert, the way Yjs has to move, both properties failed at once, with minimal cases: the concurrent edit of the moved section is lost, and a section created inside it on the other device disappears.

Behaviour found on the way:

- Concurrent moves of one section: one move wins whole (Lamport time, then peer ID). A move that would close a cycle is dropped.
- Deleting a section is a move to the trash, so a concurrent move can win over it: the section stays in the outline and still carries `deletedAt`. [data-model.md](../tech/data-model.md#invariants-tested-with-property-tests), invariant 6, now says that its place alone decides whether a section is deleted.
- The spike keeps Loro's default sort keys, without fractional-index jitter. Whether the app turns jitter on (Loro seeds it from the peer ID) is left to M01. It does, with two bytes: without jitter an insertion can undo another device's move ([data-model.md](../tech/data-model.md#the-outline-in-loro), M01-01a).

### Undo on one device (M00-10c): passed

The command layer's undo in `spikes/crdt/src/history.ts`: Loro's `UndoManager` with the configuration data-model.md then had (merge interval 500 ms; none since M00-11f, [data-model.md](../tech/data-model.md#commands)), one undo group per command, and results that name the command undone or redone (`undone`/`redone` with the command, `nothing`, or `failed` when Loro throws; Loro 1.20 documents a throw only for container types of a newer version, so no test reaches that path), taken from `onPush` and `onPop`. One fast-check property in `spikes/crdt/src/history.prop.test.ts`, 1,000 runs in every test run (10,000 also passed, in 185 s), about 18 ms per run in Node: 1–40 random steps on one device (until M00-10e at most 12; see there) — the commands of M00-10a, undo and redo — from a random base outline, then undo to the start and redo to the end. After every step the outline and the deleted sections are exactly the state before or after the command undone or redone, the result names that command, no tree node is deleted, and every section ever created is there exactly once.

Behaviour found on the way, and what the command layer does about it:

- **Undoing "create section" deletes the node**, and with it everything another device has put into it meanwhile: its title and content, and sections created below it. Redo brings them back, but once redo is gone only the history has them. Moving the section to the trash in a commit the undo stack ignores, just before the undo, does not help: Loro still deletes it, because the move is the same peer's. (Both found in experiments before the task, not kept as tests; the one-device property cannot see them.) **So a new section is born under the trash node, in such a commit, and moved to its place in the same command** (since M00-10e under a node of its own, the nursery node; see there). The undo step is then only the move, and undo moves the section back under the node it was born under (the nursery node since M00-10e), *withdrawn*, with everything in it — a unit test shows another device's title word and section there after the undo, and M00-10e brings that section back out; redo moves it to the same place again. No command and no undo ever deletes a node. [data-model.md](../tech/data-model.md#invariants-tested-with-property-tests), invariant 6, now says so. It costs one tree operation and one commit per new section (the generator of M00-10 still creates sections in place; for its 200 sections the difference is negligible); when withdrawn sections are purged is open for M01 (M01-01c). Check of the checks, in a one-off run not kept in the repository: with the section created in its place directly, the property failed at once (`node … is deleted` after create and undo).
- Within the merge interval Loro merges a commit made right after an undo group into that group, so a command without a group of its own is undone together with the command before it. Every command therefore opens its own group, and steps never merge, however fast commands follow each other. How typing in the editor merges into steps is M00-11f's question.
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
- **The place alone tells deleted from withdrawn.** A structural step changes a place and the date of a deletion, and Loro can apply one half without the other when the other device changed it since: a redo of "delete" after the other device restored the section moves it under the trash node without `deletedAt`. With new sections born under the trash node, as M00-10c had them, such a section counted as withdrawn and, being as it was born, vanished from the trash view as well — the property found that first. **New sections are now born under a second hidden root, the nursery node**, and undoing their creation moves them back there. A section under the trash node is deleted with or without `deletedAt`, which only dates the deletion; when one without it is purged is left to M01 (M01-01c). [data-model.md](../tech/data-model.md#invariants-tested-with-property-tests), invariant 6, now says so.
- **Loro pops and reports steps that change nothing.** A step that a later commit of this device with an excluded origin has left without effect — moving out the section the step had moved in — is performed, writes nothing and is reported through `onPop`; a step whose remaining operations change nothing — deleting `deletedAt` where the other device has deleted it since — writes a no-op. Loro skips only steps that remote changes left without effect. The command layer therefore compares the versions before and after each step with `doc.diff` — 0.09 ms (median, at most 7.7 ms) after an undo in a document of about 730,000 characters with its history, in Node on the laptop — and passes over every step that changed nothing, so that the result never names a command that did nothing; Loro's events do not tell, because they report deleting an absent key as a change. A step passed over can still write a move that leaves the section where it is; when the next step moves that section's neighbour past it, the two swap places, and either can be taken for the one that moved (the property met this once in 10,000 runs and now accepts either, as long as one of them is this device's to move).
- **What the other device decided later stays.** Undo and redo pass over a move or status the other device set after it had seen this device's last change of it. A move counts only while it is in effect: Loro drops a move that would close a cycle, and the undo of the earlier local command then goes ahead.
- **Concurrent changes:** undoing a move that had won over a concurrent one puts the section back where it was before, not where the other device moved it; undoing a status that had won shows the other device's value; undoing a deletion brings the text back even where the other device deleted the same text at the same time, and when both devices undo it, it comes back twice, without the space between (`o2o2`); undoing the insertion of a word that the other device has deleted since takes away only the spaces around it. Undo reverts the local change; what that change had overwritten concurrently does not come back. Whether the editor accepts such doubled text is a question for M00-11f, which tries undo in the prose editor.
- **fast-check made far fewer steps than the properties of M00-10a and M00-10c said.** Its default size keeps an array to at most 2 × `minLength` + 10 elements, whatever `maxLength` says: with a minimum of one step those properties ran about six steps on average and never more than 12. They now ask for the full length (`size: 'max'`) and pass 1,000 runs and 10,000 — in 36 and 59 s, and in 185 s — once they wait for the next task after each run (below); [quality.md](../tech/quality.md) warns about the default.
- **A freed document stays in memory while JS handles into it live.** `free()` releases a Loro document only once every handle into it — the tree, and each node and text a read returns — has been finalized, and Node finalizes them only between tasks. The properties ran synchronously, so each kept the documents of all its runs: 3,000 runs of the M00-10c property took 876 MB of WASM memory, and at 10,000 runs the properties of M00-10a and M00-10c ran out of it (`out of WASM memory`, `unreachable`). They now wait for the next task once per run and stay at about 12 MB; [quality.md](../tech/quality.md) asks this of every property that makes Loro documents. The app returns to its event loop all the time; M01 keeps work that reads Loro in a long synchronous loop, such as a migration, in slices for the same reason.
- Undoing the move of a section out of a deleted parent threw (`TreeID … doesn't exist`) in an experiment before M00-10c, once that move was itself an undo step. No node is ever deleted now, so the case does not arise; no run of this property met a `failed` result.

### Sentence anchors (M00-10d): passed, under five rules for the command layer

Anchors as the ledger stores them (`spikes/crdt/src/anchors.ts`): a Loro cursor on a sentence's first character, encoded into the sentence's record in the `ledger` map ([data-model.md](../tech/data-model.md), `SentenceRecord.anchor`) in commits the undo stack ignores. One block's text stands for the prose; how loro-prosemirror's runs of text change under an anchor is M00-11f's question. One fast-check property in `spikes/crdt/src/anchors.prop.test.ts`, 1,000 runs in every test run (10,000 also passed, in 289 s), about 28 ms per run in Node: a base text whose sentences a third device anchored, two devices, 1–60 random steps — typing, deleting, replacing, pasting sentences (each gets an anchor), marking and unmarking (`em`, `strong`, `link`), new anchors, re-anchoring as step 8 of the ledger's commit does, runs of one to four undos or redos, one- and two-way syncs, and reloading from a snapshot with a new undo stack — with both peer orders. In half the runs one typed character in four lies outside the BMP; in the other half all lie inside it, where Loro's own moves can be held to exactness. Each typed character is a code point of its own, so the test knows without asking Loro which character an anchor was made on, which characters were on its left and right then, and which code points a step of either device ever removed. After every step, on the device concerned, every anchor decodes and resolves to an offset within the text, never inside a surrogate pair, and:

- an anchor on a character that no step ever removed is alive and resolves exactly to it;
- an anchor Loro reports alive resolves to its character; one it reports dead resolves to its former place — after every never-removed character that was on its left, before every one that was on its right — and so does its `update` cursor;
- after an undo or redo, anchors change only where the carrier wrote, and a step performed takes back operations on the text, never the ledger's alone; an anchor the step carried moves only onto the character it was on, brought back. In runs without characters outside the BMP, more: it follows that character whenever its sentence's first characters came back as they were, and Loro put its cursor exactly there whenever the step brought back the only copy of the character — the head finds another place only for a character that the other device's undo brought back, where Loro's place means nothing, or one that undos on both devices brought back twice;
- at the end both devices hold the same document; a shallow snapshot keeps every anchor of a living character, and after re-anchoring the dead ones every anchor resolves in it; Loro printed nothing.

The runs reach what the property is about (per 1,000 runs, from the 10,000): a dead anchor was checked against its former place in about 830, an anchor followed its character back after an undo or redo in about 510, across a sync in about 130, after a correction for Loro's error below in about 50 (only runs with characters outside the BMP), living anchors sat on characters outside the BMP in about 390, and a shallow snapshot needed dead anchors re-anchored in about 780; the test fails when any of them comes up in fewer than 3 of 1,000. In about 50 runs an anchor's character came back without the anchor because its sentence's first characters did not come back as they were; these are counted, not demanded. In runs without characters outside the BMP the head moved an anchor away from Loro's place in 32 of 10,000, each time for a character that the other device's undo had brought back. A longer search on 2026-12-22 (seed 303, the 1,830th run, with every Loro version alike) added one more case, which the property now holds as an example: undos on both devices bring the same character back, the anchor's own copy is deleted, and the head finds the other copy. Unit tests in `spikes/crdt/src/anchors.test.ts` and `text-undo.test.ts` show each finding below on its own. Check of the checks, in one-off runs not kept in the repository: breaking one rule at a time makes the property fail — stale stored cursors instead of fresh ones (rule 1) after 2 runs, with Loro's place off where the step brought back the only copy; moving an anchor to Loro's place without looking for the head (rule 3) after 37 runs, onto another character; writing without the origin set first (rule 5) after 3 to 4 runs, with an undo that took back only the ledger's write; and not carrying at all through the coverage demand, as no anchor ever followed its character. The unit test of rule 5 fails without it too.

**Criterion "cursor stability for sentence anchors: 100 % resolvable": passed** — in every document with its history, and in a shallow snapshot once every dead anchor is re-anchored (rule 4). The command layer keeps five rules, which [versioning.md](../tech/versioning.md#anchors-under-undo-sync-and-trimming) now states:

1. **Fresh cursors for the undo stack.** Loro moves a step's cursors by the position at which each cursor was made, which the cursor stores, not by the character it names, and only by the changes made since the step was pushed. A stored anchor with text added in front of it since it was made comes back in the wrong place (unit test: 7 characters off). So just before a command, an undo or a redo, the command layer makes fresh cursors for the living anchors of the blocks concerned, hands them to `onPush`, and gets them back moved in `onPop`. Without carrying, an anchor into text that undo brings back points at the end of that text, because the restored characters are new ones.
2. **Write back only for dead characters.** After an undo or redo, an anchor whose character at the time the step's cursors were made is dead now moves to where the step put its cursor — also when it was re-anchored since, because that followed the change now undone. An anchor whose character lives keeps it: a cursor moved by positions is no better than one bound to the character itself. The ledger writes in a commit the undo stack ignores.
3. **Check the sentence's head.** Loro (1.20.0 to 1.21.4) moves a carried cursor one place too far for every character outside the BMP that a change since the step inserted in front of it (counting code points against UTF-16 code units), the other device's changes and the device's own excluded commits alike (unit test: two code units for 𝑥, moved by three). So each step also carries the first four code points of every anchored sentence, and the anchor moves only to where they are again: where Loro put the cursor, or the nearest place within 16 code points either side. Where they are not — the other device changed them, or deleted them for good — the anchor stays dead and the ledger's similarity pass finds the sentence. To be reported upstream.
4. **Shallow snapshots only after re-anchoring every anchor.** In a shallow snapshot a cursor on a character deleted before its frontier no longer resolves: Loro prints a message and returns `undefined`. When the snapshot's last operation deleted that character, Loro 1.20.0 panicked instead (`dag.rs:828`, a trap in WebAssembly) and left a lock held: the next look into the history panicked too, and neither the document nor the cursor could ever be freed. Since 1.21.0 it returns `undefined` there as well, and the document stays usable (unit test). So before a shallow export every dead anchor is re-anchored at its former place — at the end of the text, too, where Loro's cursor is bound to no character and follows the end — and so is every other cursor the project stores, such as comment anchors (M04-11). The panic had been reported upstream from Rust ([loro-dev/loro#1384](https://github.com/loro-dev/loro/issues/1384)).
5. **Set the origin before every write.** Loro (1.20.0 to 1.21.4) commits what is pending when it resolves a cursor on a deleted character, as `doc.diff` and `doc.export` do, and gives that commit the origin set with `setNextCommitOrigin` — for one commit only — or none. The undo stack takes a write so committed for a step of its own: the next undo takes back the ledger's write instead of the author's last change, and reports that it undid something (found by the property; unit test). So every write of the ledger, and of any other writer whose commits the undo stack excludes, sets its origin just before it writes, and commits explicitly afterwards ([data-model.md](../tech/data-model.md#commands)). Reading everything before writing anything would do too, but a single read in the wrong place undoes it.

Also found:

- **Loro panics in undo** (1.20.0 to 1.21.4, `string_slice.rs`, line 322 and since 1.21.1 line 286) after the other device typed a character outside the BMP and deleted it again — a case of eleven steps, twelve since 1.21.2, in a unit test, deterministic, with no cursor involved; with a BMP character nothing happens. With 1.20.0 the property met it in about one run of 4,500 when every run typed characters outside the BMP, and in none of the 10,000 runs in which half do; it ends such a run and counts it, and fails when more than 2 of 1,000 end so. Afterwards the document is broken: reading and exporting still work, but a local change traps in its commit and is in the text all the same, undo and redo refuse, and neither the undo manager nor the document can be freed. The command layer's `failed` result after such a trap therefore means: stop writing this document, keep nothing from this instance that is not already stored, reopen it from storage in a new `LoroDoc` (M00-11f), and tell the user that the undo history is gone ([data-model.md](../tech/data-model.md#commands); M01). To be reported upstream; M00-11f sees whether typing in the editor meets it.
- **`doc.diff` can report marks a text already had.** Where undo or redo sets one mark of a character, the diff between the versions before and after also names the character's other marks, set to what they were (unit test). The check that passes over steps which change nothing (M00-10e) counts such a diff as a change. Until Loro 1.21.2 that made an undo name a step that changed nothing to see: the mark of a character that an equal mark of the other device already covered. Since 1.21.3 undo writes nothing there and the diff is empty, so the check needs no comparison of marks with the state before ([data-model.md](../tech/data-model.md#commands)).
- A cursor on a deleted character resolves to its former place, side left, with an `update` cursor on the living character there; a full snapshot keeps it so. Marks do not move anchors. Offsets count UTF-16 code units, as the editor does, and there is no cursor inside a surrogate pair. `getCursor` at the end of a text returns a cursor bound to no character, which follows the end (the experiments before M00-10a had seen `undefined`); the ledger never anchors there, only the preparation for a shallow snapshot does.
- Resolving a living anchor costs about 10 µs, a dead one about 500 µs, because Loro replays history for it (Node on the laptop, a paragraph of 12 sentences after 300 edits). So the ledger re-anchors dead anchors at its next commit, and a step carries only the anchors of active sentences in the blocks it touches; which blocks those are before an undo is M04-02's question.

### Undo and sentence anchors in the prose editor (M00-11f): Loro holds, the binding does not

The prose editor of ADR-0004 with real keys, one and two editors on documents that sync, in Chromium, Firefox and WebKit (`spikes/editor/src/prose/undo.browser.test.ts` and `anchors.browser.test.ts`, one more test in `prose.browser.test.ts`; what Loro does by itself in `spikes/crdt/src/text-undo.test.ts`). `history.ts` and `anchors.ts` beside them hold what the spike had to add. The cases are chosen by hand; no property test runs through the editor yet (M02-01, M04-03).

**How typing merges into steps.** Not with Loro's merge interval: it counts from the first change of a step, not from the last, so steady typing was cut about every 500 ms, inside words too, and Enter, a citation or a command elsewhere in the document within the interval was undone together with the words around it. Undo groups do it: every change is in a group, and typing goes on with the open one until a new word starts, after a pause of 500 ms, at another place, or when another device's change arrives in the same section (Loro ends the group itself when that change is in the text being typed). Commands in the editor and elsewhere, such as moving a section, are then undone one by one, the latest first, with one undo manager for both. The manager needs no merge interval at all; the outliner spike still has one.

**Text both devices delete and both bring back** stands twice, the same on both ("Keep this this word here"), and the editor shows and edits it like any text. **We accept that.** Each device takes back its own deletion, as undo promises; when the second one does, nothing in the document tells a doubled word from one meant twice, and removing one unasked would delete an author's text. Redo on one device takes its copy away again. A paragraph brought back twice gets two IDs, but not cleanly: the binding writes nothing to Loro while it undoes, so the ID the editor's plugin gives the second copy is on that screen only. The next key in the section writes it, as part of that typing step, so undoing the typing brings the ID back twice in the document; or another device receives the paragraph twice and repairs it, as an undo step nobody asked for.

**Loro's panic after a character outside the BMP** (M00-10d) is reachable by typing: two editors, an emoji typed and deleted on one of them, a few letters typed and undone on the other. The keystroke throws, the editor goes on showing the text but takes no more input (further letters are neither shown nor stored), and closing it throws as well, because the binding takes its callbacks back from the undo manager. The spike catches the trap, touches the manager no more and tells the editor's owner. A new `LoroDoc` built from what storage already had then takes typing and undo, in the same WebAssembly instance; the broken document's memory is not given back.

**The selection undo restores** comes back on the text brought back, also after another device typed in front of it, but one place too far for each character outside the BMP typed there: after an emoji, "oday " is selected in place of "today", and the next character replaces the wrong letters. It is the error of rule 3 above, and the same check, the first characters of the selection carried along, should correct it (not tried). Looking at this showed a worse one without undo or emoji: **what another device types in front of the caret, in the same run of text, does not move the caret along.** The binding reads the caret's place from Loro only after the change is in it, so the next letters land as many places too far left as the other device typed.

**Sentence anchors when runs of text are deleted or joined.** They do not keep resolving by themselves:

- Inserting a citation, or Enter, in front of a sentence deletes the rest of the run and creates it anew. Loro reports the anchor dead, at the end of the first run.
- Removing the citation, or Backspace at the start of a paragraph, deletes the second run. Loro then reports an anchor in it **alive**, at an offset in a text the document no longer shows. `getCursorPos` alone does not tell; whether the run is still in the section does.
- Deleting a sentence can hand its anchor to the next one. The binding writes the difference between the old and the new text, so when "Two is second." goes in front of "Three is third.", the T of "Two" stays and that of "Three" is deleted: the deleted sentence's anchor is alive on the third sentence, and the third sentence's is dead.

They all hold once the edit carries them: before an edit the anchors' positions are known, ProseMirror's mapping says where each went or that it was deleted, and the cursor is written anew where Loro's differs (`anchors.ts`; typing and formatting write nothing). The other device finds the sentences again when the anchors written with the edit arrive. Through undo, Loro does its part: it moves a cursor that a step carries from the deleted run into the new one that undo creates. But `LoroUndoPlugin` takes `onPush` and `onPop` for itself, so a step carries the selection and neither anchors nor the command's name, and it leaves none when its editor closes; the command layer's undo (M00-10c, M00-10d) and this plugin exclude each other. Undo works without the plugin, because the sync plugin alone shows what an undo changed, but then nothing keeps repairs out of it: the new ID of a paragraph that an undo brought back twice is written as an undo step of its own, which empties the redo stack, and the next undo only takes back the repair, which is made again; undo never gets past it (test "records a gap: the repair of an ID …"). So a repair has to be written with an origin the undo stack excludes, which the binding has no way to say.

**Concurrent editing loses text.** When one device joins two paragraphs with Backspace while another types in the second, the words typed there are gone on both devices, without a word to either author: the binding deletes the paragraph and writes its old text into the one before. Words typed behind the place of a new citation end up in front of it. Both are tests ("records a gap: words another device types …"), ADR-0004's gap 3 for prose, and against the second non-negotiable of AGENTS.md.

**For M00-11j.** Nothing here speaks against Loro. Six more faults are the binding's, the first of them the gravest: words lost when paragraphs are joined, the caret not moved along, the anchors it breaks when it writes, the undo callbacks it takes, repairs either unwritten or in the way of undo, and closing after a panic. A binding of our own that applies ProseMirror's steps to the runs they touch, and Loro's changes to the document as steps, would avoid all but the first by its design. Joining needs a decision of its own in any binding: Loro cannot move text from one container to another, so words that arrive in a joined paragraph must be found and brought after it, or shown to the author. The rules for whichever binding M01 uses are in [data-model.md](../tech/data-model.md#commands), [versioning.md](../tech/versioning.md#anchors-under-undo-sync-and-trimming) and [editor.md](../tech/editor.md).

### Typing latency (M00-11a): limit missed, the binding is the largest part left

The prose editor of ADR-0004 (`spikes/editor/src/prose/`) with a generated section of 20,029 words — 152 paragraphs, 162 footnotes, 173 citations, 9 formulas, 124 marks — on the lab page `prose/`. The same section in three surfaces says who spends the time: the editor bound to Loro through `loro-prosemirror`, the same editor without a binding (and so without an undo history), and a copy of its DOM in a plain editable element, which is the browser alone. The page types by script at the start, middle and end (`execCommand('insertText')`, the main thread's work until the page is laid out again) and then lets a person type, watching each key with Event Timing (`spikes/lab/src/prose/`). `e2e/perf/prose-typing.spec.ts` types with real keys at 4× CPU throttling and attaches the numbers to the nightly report; it checks that the measurement is complete, not a limit.

Measured on the cloud machine (x86_64, 4 cores) on 2026-12-21, headless Chromium 160 as a phone (360 × 780), three runs, each with 96 keys per surface, one every 60 ms, in the middle of the section, and 20 characters by script at each place. Event Timing reports from the key to the next frame on screen, in steps of 8 ms and nothing under 16; the release of a key is left out, because its frame may hold the next character. "Handled" runs from the key until the text, the editor and Loro hold it:

| 20,000 words, 4× throttling | With Loro | ProseMirror alone | Plain element |
|---|---|---|---|
| Event Timing p95, whole section laid out | 72–80 ms | 64 ms | 56 ms |
| **Event Timing p95, paragraphs off screen skipped** | **32–48 ms** | **24–32 ms** | **16 ms** |
| handled, median (p95), skipped | 17–20 (22–31) ms | 8–10 (13–14) ms | 5–6 (7–8) ms |
| by script, median (p95), skipped | 11–20 (14–36) ms | 6–8 (7–10) ms | 3–4 (3–5) ms |
| opening the section, skipped (all laid out) | 290–400 (570–720) ms | 75–110 (210–320) ms | |

One run each, skipped: a section of 2,000 words 32, 24 and 16 ms by Event Timing; the 20,000 words inside the 300-page project of M00-10 the same, so the document around the section adds nothing. Without throttling every surface is at or under 16 ms in Chromium, Firefox 162 and WebKit; the handled median with Loro is 3.6, 4.4 and 5.2 ms, without Loro 2.1, 2.0 and 3.2 ms. The perf spec repeats the default run; `?layout=all` and `?words=2000` repeat the others by hand; the run inside the project, those in Firefox and WebKit and the profile below were made once and their scripts not kept.

**Where the time goes:**

1. **Layout and painting of text nobody sees** — in a long section the largest part, and the browser's, not the editor's: the plain element alone needs 56 ms. `content-visibility: auto` on the paragraphs removes it. Alone it breaks the caret in all three engines (seen with the browser test below and the plugin's rule taken out): ↓ from the last laid-out paragraph went to the end of the text in Firefox and over 35 paragraphs in WebKit, and Ctrl+End missed the last paragraph in Chromium. So a plugin keeps the paragraphs around the caret, the first and the last laid out (`laid-out.ts`); a browser test compares the caret after 71 keys — arrows, page keys, Ctrl+Home and Ctrl+End — with the fully laid-out text: the same in every engine. The lab page skips by default; `?layout=all` lays everything out. M02-02 takes both over; footnote numbers must then come from the editor, because a skipped paragraph contains its CSS counters.
2. **The binding**, 8–10 ms per key at 4× throttling (1.5 ms without), more than ProseMirror itself. A profile without throttling, per character: 1.8 ms in the dispatch, 1.4 of it writing to Loro (`updateLoroToPmState`), of which 1.1 ms compare the section's 152 paragraphs with their Loro containers from both ends, each step a call into WebAssembly; the commit takes about 0.2, turning the selection into cursors 0.1. The comparison grows with the paragraphs of the section, not with the change. A binding that applies ProseMirror's steps to the one text they touch would not need it; by the profile (an estimate, not measured) that leaves less than half of the binding's time.
3. **ProseMirror**, 3–5 ms per key over the plain element at 4× throttling.

The first characters after opening are the slowest, up to 96 ms at 4× throttling, while the browser still compiles the binding's code.

**Against the limit.** 16 ms by Event Timing at 4× throttling is missed with Loro (32–48 ms), and here ProseMirror alone misses it too (24–32 ms); only the plain element just reaches it. Event Timing includes the wait for the next frame, up to 16.7 ms on a 60 Hz screen, so a p95 of 16 ms leaves the work itself almost no time there. The budget in quality.md stays as it is: M00-11e measures the reference phone, whose screen and processor this throttling only imitates, and M00-11j judges the criterion on those numbers. M00-11j also weighs a binding of our own: it would bring the editor closer to ProseMirror alone, and the losses recorded in ADR-0004 (gaps 1 and 2 of the outliner, gap 1 of the prose editor) already argue for it. Nothing here argues against Loro: its own part, the commit, is a small share of the binding's time.

Not in these numbers: citeproc's citations and KaTeX's formulas (the spike shows plain labels), the sentence ledger's commit, spelling and grammar checks, an on-screen keyboard, and a screen reader, for which the browser also keeps an accessibility tree of the section.

### Typing latency on the devices (M00-11e): 16 ms missed in every run, by the browser alone too

The maintainer ran the lab page `prose/` (build `88abec0`, the section of 20,029 words, paragraphs off screen skipped) on 2026-12-22: Galaxy S21 FE in Brave 159, iPad Air in Safari 27.2, and a Windows PC (x86_64) in Brave 159. Brave is Chromium. The PC is the maintainer's laptop, which they use with Windows and with CachyOS; under CachyOS it was not measured. By hand two sentences per surface, with the device's usual keyboard. Medians, p95 in parentheses, always **with Loro · ProseMirror alone · plain element**:

| Milliseconds | Galaxy S21 FE | iPad Air | Windows PC |
|---|---|---|---|
| characters typed by hand | 96 · 109 · 87 | 45 · 46 · 56 | 40 · 45 · 65 |
| **Event Timing, p95** | **48 · 48 · 40** | **96 · 56 · 72** | **32 · 24 · 32** |
| until painted, median | 19.8 · 17.3 · 15.5 | 37.6 · 38.8 · 37.0 | 10.5 · 6.7 · 5.3 |
| until handled, median (p95) | 9.5 (14.4) · 5.7 (9.5) · 4.3 (7.1) | 35.4 (75.9) · 34.9 (48.8) · 32.4 (69.2) | 7.7 (14.9) · 4.0 (69.3) · 2.7 (86.4) |
| by script, median over the three places | 5.9–6.6 · 2.5–2.8 · 1.2–1.4 | 3.3–3.8 · 3.0–3.5 · 1.8–1.9 | 4.9–5.3 · 2.2–2.5 · 1.1–1.3 |
| opening the section | 69 · 19 · – | 33 · 10 · – | 67 · 15 · – |

- **The limit does not isolate the editor's share.** In these runs the plain element misses 16 ms by Event Timing on all three devices, although every surface kept it without throttling on the cloud machine (M00-11a). With 40 to 109 characters per surface the p95 is also noisy: on the iPad and the PC ProseMirror alone comes out ahead of the plain element. M00-11j needs a criterion that measures our share, for instance the time an editor adds over the plain element, or the work per character.
- **The binding costs more than ProseMirror**, as on the cloud machine: by script it adds about 3.4–4.1 ms per character on the phone and 2.4–3.1 ms on the PC; ProseMirror adds 1.2–1.4 and 1.1–1.4 ms. By hand the phone's median until painted is 2.5 ms later with Loro than without.
- **On the iPad the browser or its keyboard takes the time:** about 32 ms pass before the plain element has the character, and the three medians lie within 2 ms. Outliers up to 152 ms came with Loro, but 45 characters are too few for a p95 that means anything.
- **Reading the PC's p95 "until handled":** 69 and 86 ms without Loro beside 24 and 32 ms by Event Timing. Presumably the page counts from the Shift key of a capital letter, whose `keydown` starts its clock; Event Timing does not. The medians are unaffected.
- An earlier run on the phone the same day gave the same numbers by script, but nobody had typed into two of the three surfaces; it is not in the table.
- Seen by the maintainer on the iPad: placing the caret near the top or bottom edge of the screen makes the text jump, and the overview is lost. The cause is not known; M02-02 looks into it.

### Typing latency with a binding of our own (M00-11k)

The section of 20,029 words as one `LoroText` with the binding of [ADR-0004](0004-editor-prosemirror.md#spike-results-m00-11k-a-section-of-prose-as-one-loro-text), measured like M00-11a (`e2e/perf/prose-typing.spec.ts`, now for both bindings): Chromium on the cloud machine, 4× throttled, three runs per binding one after the other on 2026-12-31. Ranges are over the runs; "by script" also over the three places in the section.

| Milliseconds | `loro-prosemirror` | Our binding | ProseMirror alone | Plain element |
|---|---|---|---|---|
| by script, median | 12.8–22.1 | 9.1–13.0 | 6.4–9.8 | 3.2–4.6 |
| added to ProseMirror in the same run | 5.3–13.0 | 1.3–5.2 | – | – |
| by keys, until handled, median | 16.0–21.8 | 11.0–13.9 | 9.6–12.3 | 5.9–7.9 |
| by keys, until painted, median | 25.6–34.1 | 20.7–25.0 | 19.7–25.9 | 13.0–17.0 |
| Event Timing, p95 | 40–64 | 32–40 | 32–40 | 24 |
| opening the section | 284–313 | 232–287 | 56–86 | – |

- **The binding's share falls to less than half,** and what is left on top of ProseMirror is 1–5 ms on this throttled machine. By Event Timing the editor with Loro can no longer be told from ProseMirror alone.
- **The limit of 16 ms is still missed,** by the plain element too (24 ms). That repeats M00-11e: the limit does not measure our share, and M00-11j needs one that does.
- **Loro itself takes little.** In Node, without throttling (one-off scripts, not kept), a letter with its commit takes 0.03 ms in a text of 120,840 characters (p95 0.13; 0.1 ms, p95 0.26, for the whole of our part, ProseMirror's state included), another device's letter 0.07 ms to import, undo 0.05 ms.
- **Opening gains less,** and stays about three to five times ProseMirror alone at this throttling. Part of the gain is that a footnote is only a mark here: its text is not in the section. Reading the text from Loro takes about 9 ms of it in Node; the rest was not taken apart.

Not measured on the devices. The lab page takes `prose/?binding=text` once this is on `main`.

### Importing updates (M00-11n): one by one, not in one batch

M00-10 left a question open: one call of `importBatch` for all 500 update files blocks the main thread for 0.2–0.4 s, where AGENTS.md allows 8 ms at a time. The 300-page project of M00-10 with Loro 1.21.3, in Node on the cloud machine, a fresh process for every run, medians of five; one-off scripts, not kept. The snapshot comes before that (60 ms) and the first view after it (30 ms) in every case. "Slices" imports the files one by one with `import` and gives way to the browser after 6 ms:

| Update files | One batch | Slices: in all | Slices: longest block | and the second longest |
|---|---|---|---|---|
| 2 of this device | 236 ms | 35 ms | 33 ms | 2 ms |
| 20 of this device | 251 ms | 48 ms | 33 ms | 7 ms |
| 250 of this device | 311 ms | 112 ms | 33 ms | 7 ms |
| 20, half from another device | 254 ms | 285 ms | 193 ms | 36 ms |
| 250, half from another device | 328 ms | 518 ms | 191 ms | 35 ms |
| 500, half from another device | 385 ms | 816 ms | 193 ms | 36 ms |
| the same, one device after the other | 385 ms | 640 ms | 210 ms | 32 ms |

The engines, five runs after each other in one page, medians for Chromium · Firefox · WebKit. "By way of a second document" stands for a worker, in Node and here: a second document imports everything and exports one snapshot, which the first then imports; no worker was started, so its start and the hand-over are not in the numbers.

| Milliseconds | 100 files of this device | 100, half from another device | 500, half from another device |
|---|---|---|---|
| One batch | 224 · 247 · 231 | 227 · 252 · 226 | 299 · 346 · 299 |
| Slices: in all (longest block) | 43 · 51 · 41 (17 · 18 · 14) | 307 · 347 · 293 (168 · 175 · 161) | 755 · 930 · 729 (163 · 173 · 157) |
| By way of a second document: there, snapshot included | 321 · 363 · 328 | 320 · 369 · 328 | 406 · 479 · 424 |
| … and then here, in one block | 43 · 50 · 43 | 44 · 51 · 42 | 45 · 52 · 44 |

- **The batch costs about 240 ms however little is in it,** and every file after that only 0.3 ms. `import` has no such share: the first call takes 33 ms, each further one about 0.3 ms, or 1.2 ms where the files of two devices alternate. So for what the device wrote itself, which is the usual case after a crash, slices are faster as well as gentler.
- **Where two devices changed the same lists at the same time, one call takes 160–210 ms, once.** Presumably Loro then unpacks the history that it otherwise leaves packed. No slicing divides that; every later merge takes 1–4 ms. The same is to be expected once while the author types, when the first change of that kind arrives; one that only touched text took 35 ms then, and the next ones 1 ms.
- **In a worker** only the merged snapshot blocks the main thread, for about 45 ms. With the files of this device alone, opening takes longer that way (20 files in Node, all snapshots included: 421 ms, 108 in slices). With 500 files of two devices it takes 573 ms, the batch 445 and slices 876. For a moment two WebAssembly memories hold the whole project.
- **The update files of this device do not stand on their own.** One that was written after another device's changes had arrived builds on them, and Loro parks it until they are there (checked: the last words are missing until then). The project measured here does not show this, as its two devices wrote apart.
- `import` also says which file Loro cannot read, so that one can be set aside and reported; `importBatch` does not (security review of M00-10).
- The document is the same either way (compared as JSON and by version).

**Recommendation for M00-11j, for M01-03:** import the snapshot, then all update files that are there, one by one and in slices, and let the author edit when they are in. In the usual case that is a tenth of a second later than with the snapshot alone; nobody sees a text without the last words written here, or has it move while typing; and the one long call falls into the opening, where nobody types yet. It is a known exception from the 8 ms, on a phone longer than here (M00-10: 287 ms for the batch where the laptop took 162). What arrives later is imported file by file, too, and waits for a running composition like every change from elsewhere; its one long call can then meet the author typing. So M09-02 measures it on the phone and moves the merge into a worker if it is felt there, which could then store the merged snapshot, too. No worker for now: it makes the usual case slower and needs the memory twice.

### A criterion for typing latency (M00-11n)

M00-11e and M00-11k found that 16 ms by Event Timing is missed by the browser alone and does not measure our share. Four more runs per binding (`e2e/perf/prose-typing.spec.ts`, Chromium on the cloud machine, 4× throttled, 2027-01-01) compare the candidates. "Added" is the editor's number minus that of the plain element in the same run:

| Milliseconds, four runs | `loro-prosemirror` | Our binding | ProseMirror alone |
|---|---|---|---|
| Event Timing, p95 (plain element: 24) | 24 · 24 · 32 · 24 | 24 · 24 · 24 · 24 | 24 in all |
| until handled, median (plain: 4.2–4.7) | 13.1–13.3 | 9.5–10.7 | 7.3–7.9 |
| **added to the plain element, median** | **8.5–9.0** | **5.0–6.3** | **2.8–3.4** |
| added to the plain element, p95 | 9.8–10.7 | 4.9–7.7 | 2.7–4.2 |

Event Timing counts in steps of 8 ms and includes the wait for the next frame. Here it tells none of them apart. In M00-11k it put our binding level with ProseMirror alone at 32–40 ms and `loro-prosemirror` at 40–64, on the same kind of machine, while the plain element had 24 ms both times. What is added is steady within a session and tells the bindings apart. It still grows with a slower machine: on 2026-12-31 `loro-prosemirror` added about 10–14 ms and our binding about 5–6 (from the medians of M00-11k).

**Recommendation for M00-11j:** in place of "typing latency p95 ≤ 16 ms" quality.md limits what we add: **at most 8 ms per character more than a plain element with the same text in the same run,** until the text, the editor and Loro hold it (median, 4× throttled Chromium, nightly). Our binding keeps it with 1.7–3 ms to spare, which citations (M03) will need; `loro-prosemirror` misses it, if only by 0.5–1 ms here. M00-11j checks the number on the CI machine that is to enforce it. Event Timing stays in the report, without a limit: in M00-11k our binding, like ProseMirror alone, was 8–16 ms behind the plain element, one or two of its steps.

On the devices the lab page `prose/` shows both. On the phone `loro-prosemirror` added 5.2 ms (median, M00-11e); our binding was not measured there.
