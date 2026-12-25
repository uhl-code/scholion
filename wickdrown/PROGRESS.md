# Progress

The brief is `BRIEF.md`, the plan `PLAN.md`, decisions are in `DECISIONS.md`.

| Milestone | State |
|---|---|
| M1 Foundation | simulation, collision, navigation, renderer done; SDK, input, save open |
| M2 Vertical slice | region 1 playable by the bot, rendered; HUD, audio, menus open |
| M3 Visual reviews | open |
| M4 Content | 5 of 20 arenas; all enemies and bosses exist in the simulation |
| M5 Meta layer | open |
| M6 Balancing and QA | bot runs in Node; region 1 is still far too easy |
| M7 Submission package | open |

## Notes

- `public/data/` is generated (`npm run bake`) and not in git.
- Scholion's `pnpm verify` cannot run in this cloud container (Node 22 instead of the pinned 26, pnpm's native binary missing). The game has its own checks.
