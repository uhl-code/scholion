# Wickdrown: plan

The brief is in `BRIEF.md` (re-read it at the start of every milestone). State of the work: `PROGRESS.md`. Choices: `DECISIONS.md`.

## Shape of the code

| Folder | Job |
|---|---|
| `src/core` | RNG, math, event queue |
| `src/world` | Level builder (geometry kit), collision (BVH + moving boxes), navigation, arenas as data |
| `src/sim` | The whole game without rendering: player, enemies, bosses, weapons, upgrades, encounters, director. 60 Hz, seeded, runs in Node |
| `src/render` | three.js view of the simulation: materials, creatures, particles, post, sky, first-person view |
| `src/audio` | Synthesis worker, mixer, adaptive music |
| `src/platform` | CrazyGames adapter, save, input, touch, i18n, quality |
| `src/ui` | HUD and menus |
| `src/qa` | Debug API and bot, compiled only into the `qa` build |
| `tools` | Offline baking (creatures, light), campaign bot, covers, videos, trailer, packaging |

## Milestones

1. **Foundation**: project, SDK adapter, input, player, collision, renderer with presets, tests.
2. **Vertical slice**: opening, first arena, sidearm, three enemies, an upgrade choice, final art and audio.
3. **Visual review** of the slice, three rounds.
4. **Content**: village, cathedral, archive, lighthouse; review round after each.
5. **Meta layer**: unlocks, endless, daily, achievements, settings.
6. **Balancing and QA**: bot campaign, browser checks.
7. **Submission package**: zip, covers, videos, metadata, QA report, reviewer pass.
