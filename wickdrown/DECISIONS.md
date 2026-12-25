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
