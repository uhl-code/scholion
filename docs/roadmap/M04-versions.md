# M04 — Versions and provenance

**Goal:** every sentence has its own history and variants; the whole project has snapshots, comparisons and experiments; the origin of every sentence is visible.

**Feature IDs:** VER-02…08, TXT-11 (full rail), TXT-12, COL-01 (comment basics).

**Specs:** [versioning.md](../tech/versioning.md).

## Tasks

- [ ] **M04-01 Segmentation module.** Rules per language with corpus ≥ 300 sentences each for de/en/fr; accuracy gates in CI.
- [ ] **M04-02 Ledger engine.** Commit triggers, anchor and similarity passes, split/merge, deleted records, cursor re-anchoring, coalescing and sealing; runs in idle slices.
- [ ] **M04-03 Ledger property tests.** Invariants 1–5 of versioning.md with random edit scripts including concurrent peers.
- [ ] **M04-04 History UI.** Mod+Shift+H popover and inspector tab: timeline, word-level diff, restore, copy; deleted-sentences view per block.
- [ ] **M04-05 Variants.** Create, edit, switch (Alt+[ / Alt+]), compare side by side; paragraph-scope variants.
- [ ] **M04-06 Provenance.** Origins recorded from all commands (typed, pasted, imported, restored, variant, template; ai/external wired later); margin markers; heat-map view with accessible patterns.
- [ ] **M04-07 Snapshots.** Manual (Mod+S flow), automatic triggers; History view timeline.
- [ ] **M04-08 Compare.** Snapshot vs. snapshot or now, per section, side by side and inline, word-level.
- [ ] **M04-09 Restore snapshot.** Non-destructive restore as new state.
- [ ] **M04-10 Experiments.** Fork, banner, adopt, discard.
- [ ] **M04-11 Comments.** Anchored comments, list, resolve, filter; review mode (comment-only).
- [ ] **M04-12 Performance.** Ledger commit ≤ 5 ms for 1,000-sentence sections; history storage measurements on the 300-page generator.
- [ ] **M04-13 Tests.** Scenario 6; restore/variant e2e on three viewports.

## Demo script

1. Rewrite one sentence five times over ten minutes; open its history; restore version 2; undo the restore.
2. Create two variants of a difficult transition and switch between them; compare them.
3. Name a snapshot "Draft for supervisor"; change three sections; compare with the snapshot.
4. Start an experiment that reorders the outline; discard it; start another and adopt it.

## Exit criteria

- Property tests green with ≥ 10,000 random scripts nightly; budgets met; accessibility of history and diff views verified with a screen reader.
