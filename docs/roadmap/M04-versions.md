# M04 — Versions and provenance

**Goal:** every sentence has its own history and variants; the whole project has snapshots, comparisons and experiments; the origin of every sentence is visible.

**Feature IDs:** VER-02…08, TXT-11 (full rail), TXT-12, COL-01 (comment basics).

**Specs:** [versioning.md](../tech/versioning.md).

## Tasks

- [ ] **M04-01 Segmentation module.** Rules per language with corpus ≥ 300 sentences each for de/en/fr; accuracy gates in CI. The rules and a first corpus exist since M00-12; add sentences from texts the rules have not seen and measure those before changing a rule. Decide a longest block and a longest language tag at import and sync, and segment long blocks off the main thread: hostile text takes about 11 µs per character, and 17 million line breaks exhaust the memory (security review of M00-12).
- [ ] **M04-02 Ledger engine.** Commit triggers, anchor and similarity passes, split/merge, deleted records, cursor re-anchoring, coalescing and sealing; runs in idle slices. Keeps the six anchor rules of [versioning.md](../tech/versioning.md#anchors-under-undo-sync-and-trimming) (M00-10d; the spike's code is in the git history, [ADR-0003](../decisions/0003-crdt-loro.md) names the commit): carries fresh cursors and sentence heads through every command, undo and redo, and decides which anchors a step carries — those of the active sentences in the blocks the step touches, which for an undo or redo must be known before it runs; re-anchors dead anchors at the block's next commit (a dead anchor resolves in about 500 µs, a living one in about 10 µs); sets the ledger's origin before every write; carries anchors where words are taken out and put in again (rule 6, which our own binding made shorter, M00-11j); follows the texts of footnotes, which stand in containers of their own, so that a changed footnote makes a version of its sentence and restoring brings its text back. Its property test takes over the spike's oracle and invariants (`spikes/crdt/src/anchors.prop.test.ts` in the M00-10d commit).
- [ ] **M04-03 Ledger property tests.** Invariants 1–5 of versioning.md with random edit scripts including concurrent peers.
- [ ] **M04-04 History UI.** Mod+Shift+H popover and inspector tab: timeline, word-level diff, restore, copy; deleted-sentences view per block. The first content of the inspector: `apps/web/src/shell/app-frame.tsx` has its region from 1024 px on (M00-05a), to be marked as a `REGION` so that F6 reaches it ([interaction.md](../ux/interaction.md#focus-management)); the toggle, the side sheet on tablets and the bottom sheet on phones ([components.md](../ux/components.md#inspector)) come with whichever task fills it first, this one or an earlier one. What is known about ways to build a bottom sheet stands in [components.md](../ux/components.md#dialog-and-sheet).
- [ ] **M04-05 Variants.** Create, edit, switch (Alt+[ / Alt+]), compare side by side; paragraph-scope variants.
- [ ] **M04-06 Provenance.** Origins recorded from all commands (typed, pasted, imported, restored, variant, template; ai/external wired later); margin markers; heat-map view with accessible patterns.
- [ ] **M04-07 Snapshots.** Manual (Mod+S flow), automatic triggers; History view timeline. A copy of the project without its history, for whoever has to be rid of deleted words: nothing else removes them from the file ([What is deleted](../tech/data-model.md#what-is-deleted), M01-01c).
- [ ] **M04-08 Compare.** Snapshot vs. snapshot or now, per section, side by side and inline, word-level.
- [ ] **M04-09 Restore snapshot.** Non-destructive restore as new state.
- [ ] **M04-10 Experiments.** Fork, banner, adopt, discard.
- [ ] **M04-11 Comments.** Anchored comments, list, resolve, filter; review mode (comment-only). Comment anchors are Loro cursors under the same rules as sentence anchors ([versioning.md](../tech/versioning.md#anchors-under-undo-sync-and-trimming)), re-anchored before any shallow snapshot.
- [ ] **M04-12 Performance.** Ledger commit ≤ 5 ms for 1,000-sentence sections; history storage measurements on the 300-page generator.
- [ ] **M04-13 Tests.** Scenario 6; restore/variant e2e on three viewports.

## Demo script

1. Rewrite one sentence five times over ten minutes; open its history; restore version 2; undo the restore.
2. Create two variants of a difficult transition and switch between them; compare them.
3. Name a snapshot "Draft for supervisor"; change three sections; compare with the snapshot.
4. Start an experiment that reorders the outline; discard it; start another and adopt it.

## Exit criteria

- Property tests green with ≥ 10,000 random scripts nightly; budgets met; accessibility of history and diff views verified by keyboard, role queries and axe; the manual screen-reader check is due before releases (D-14).
