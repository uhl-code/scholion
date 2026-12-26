# Progress

The brief is `BRIEF.md`, the plan `PLAN.md`, decisions are in `DECISIONS.md`.

| Milestone | State |
|---|---|
| M1 Foundation | done |
| M2 Vertical slice | done |
| M3 Visual reviews | done, twelve rounds in `VISUAL_REVIEW.md` |
| M4 Content | done: 20 encounters, 10 enemies, 4 bosses, 6 weapons, 34 upgrades |
| M5 Meta layer | done: levels, 17 deeds, endless, daily, settings, saves |
| M6 Balancing and QA | done, results in `QA_REPORT.md` |
| M7 Submission package | done, built by `npm run package`, `npm run covers`, `npm run videos` |
| M8 Finer graphics, graphics control, trailer | done: see round 11 in `VISUAL_REVIEW.md` and `npm run trailer` |
| M9 The game explains itself | done: page "How to play", hints at the right moment, names and keys in the display |
| M10 New hands, the story is told | done: `src/render/creatures/hands.ts`, `src/app/story.ts`, round 12 in `VISUAL_REVIEW.md` |

## What a person still has to do

The checklist at the end of `QA_REPORT.md`: real graphics card, real phone, Safari, and listening to the sound.

## Notes

- `public/data/`, `dist/` and `submission/` are generated and not in git.
- Scholion's `pnpm verify` cannot run in this cloud container (Node 22 instead of the pinned 26, pnpm's native binary missing). The game has its own checks: `npm test`, `npm run e2e`.
