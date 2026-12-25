# Decisions

- **Name: Wickdrown.** Candidates and what a web search on 2026-12-25 found: *Drownlight* (a city builder on Steam, taken), *Wickfall* (a game on itch.io, taken), *Emberwane* (free, but one letter from the released *Emberbane*), *Gloamwick* (free, but close to the browser game *Gloamwood* and to *Gloamryn*), *Wickdrown* (no game, no other use found, also in a second, wider search). This is a web search, not a trademark search.
- **Where the code lives:** `wickdrown/` on the session branch of the Scholion repository, with its own `package.json` outside the pnpm workspace. No pull request; it is not part of Scholion and must not reach `main`. The only change to Scholion is one ignore line in `.prettierignore`.
- **Generated binaries are not committed** (repository rule: nothing over 1 MB without asking): `submission/` is delivered as files and rebuilt by `npm run package`.
- **Simulation separate from the view.** All rules run at 60 Hz without rendering, so that the bot plays the campaign in Node in seconds and frame rate cannot change the game.
- **Extra action: Flare.** The lantern can burn 30 Light in a burst that stuns. It gives the player a way *into* the dark at will, which makes low Light a choice instead of an accident.
- **Health is separate from Light** (brief leaves it open). Embers restore Light and, a little, health, so that aggression also heals.
- **Enemies walk on a navigation height field**, one walkable height per 0.5 m cell. Arenas are built as terraces instead of stacked floors.
- **Creatures are sculpted offline** as signed distance fields and meshed by a build tool; light and ambient occlusion of the arenas are baked offline too. Both ship as small binaries.
- **Textures:** CC0 from ambientCG as WebP, two maps per material (colour; normal XY + roughness).
- **Typeface:** Grenze and Grenze Gotisch (SIL OFL), subset and bundled.
- **Enemies in a held circle slow it instead of stopping it.** Stopping it completely allowed fights without end.
- **No fight may hang.** Walkers that are caught somewhere come from another side, the last enemies are marked, and a Warden's guard breaks under steady fire. Checked with many seeds for every encounter.
- **Balance is measured with three simulated players** ("new", "average", "good"), tuned to react late, miss, stand still and overlook marks. They are no replacement for people; the numbers in `QA_REPORT.md` are estimates.
- **Draw call limit of our own on Low: 130.** The brief sets 150 for Medium; Low should stay below it.
- **Colour of the covers** is slightly stronger than in the game, because they are seen small on a page.
- **Playing time stays below the target.** The brief asks for 2 to 4 minutes per encounter and 60 to 90 minutes in all; simulated players need 1 to 3 minutes and 35 to 50 minutes of fighting. Longer fights would only have meant more of the same enemies, and the brief puts variety before amount. If real players finish too fast, `count` and `time` in `src/sim/data.ts` are the two numbers to raise.
- **A safety net against being locked in.** Standing for two seconds where no way leads on brings the player back to the last safe place, without harm.
- **Input is tested with real events only.** The bot goes past keyboard, mouse and touch; a broken touch layer stayed unnoticed because of that.
