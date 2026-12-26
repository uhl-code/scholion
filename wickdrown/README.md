# Wickdrown

A first-person shooter for the browser. The sun has been drunk. You carry the last lantern, and its light is ammunition, armour and bait at once: with much light you see far and everything sees you, in the dark you hit harder but see little.

20 encounters in four regions, four bosses, ten kinds of enemy, six weapons, 34 upgrades, an endless mode and a daily challenge. Desktop and mobile, English and German.

## Start

Needs Node 22 or newer. In this folder:

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173. The first start builds the arenas and creatures, which takes about a minute.

## Build

```bash
npm run package
```

Checks the types, builds `dist/` and packs `submission/game.zip`. To look at the build itself:

```bash
npm run preview
```

Cover images, videos and the trailer are drawn from the game: `npm run covers`, `npm run videos`, `npm run trailer` (needs ffmpeg; slow without a graphics card).

The trailer (`submission/trailer/`, 30 seconds with sound) is for your own page, social media or a press kit. It does not belong into the video field of the CrazyGames form, which wants silent videos of 15 to 20 seconds; those are in `submission/videos/`.

## Graphics levels

Settings, "Picture", "Graphics": five steps with − and +, or Automatic (the default). Automatic begins at Medium, lowers the resolution and then the step when the game runs too slowly, and tries High between two fights when a computer has room to spare; phones stay at Medium at most, and Ultra is never chosen by itself. A step or resolution set by hand is never changed. Resolution and pictures per second can be limited separately. The steps are defined in `PRESETS` in `src/render/gfx.ts`.

## On a phone in the same Wi-Fi

```bash
npm run preview
```

The command prints a "Network" address such as `http://192.168.1.20:4173`. Open it on the phone with this ending:

```
http://192.168.1.20:4173/?useLocalSdk=true
```

Without the ending the CrazyGames SDK switches itself off outside of localhost. The game then still runs, saves in the browser and finds out by itself that it is on a phone. Should it still show keys, tap once: from the first touch on it plays by touch.

## Tests

```bash
npm test
```

```bash
npm run e2e
```

`npm test` runs the simulation in Node, `npm run e2e` runs the browser checks (about ten minutes; needs Playwright, which is not in `package.json`: `npm install --no-save playwright`, then `npx playwright install chromium`). `npm run e2e -- flow sdk` runs single ones.

| Check | What it covers |
|---|---|
| `production` | size, number of files, relative paths, no debug access, no console output, no foreign requests |
| `adapt` | Automatic: begins at Medium, goes down and up with the device, leaves chosen settings alone |
| `power` | the graphics control: all five steps, resolution, frame cap, counter, Automatic, what is saved |
| `story` | the opening: once, to be left at any time, no gameplay for the platform; sentences of the fights, daylight at the end |
| `device` | touch or keys: phones that also report a fine pointer, an iPad, the first tap, a platform that answers late, a laptop with a touch screen |
| `help` | the page on how to play and the hints: own keys, thumbs on a phone, way there and back |
| `flow` | first click, keys, pointer lock lost and refused, tab switch, lost graphics context, death and restart, rebinding, daily challenge, long frames |
| `keys`, `touch` | every action with real keys, mouse and fingers |
| `sdk` | order of the SDK calls, missing or late SDK, muted audio, saves |
| `screens` | every screen and size, English and German, text never below 12 px |
| `sound` | loudness and clipping of music and effects |
| `performance-medium`, `performance-low` | draw calls and triangles in all arenas |
| `endless` | long session without growing memory, same fight at 30, 60 and 144 fps |
| `campaign-1` to `-4`, `phone-1` to `-4` | the bot plays all 20 encounters on desktop and as a phone, with a reload before each |

## Where things are

| Folder | Job |
|---|---|
| `src/sim` | the whole game without pictures: player, enemies, bosses, weapons, upgrades; 60 steps a second |
| `src/world` | building kit, arenas, collision, paths |
| `src/render` | three.js view, creatures, effects, hands |
| `src/audio` | synthesized sounds and music |
| `src/app` | game states, input, touch, SDK, saves, languages |
| `src/ui` | HUD and menus |
| `src/qa` | bot and debug access, not part of the production build |
| `tools` | textures, baking, covers, videos, trailer, packing |

Content is data: weapons, enemies, upgrades and encounters are in `src/sim/data.ts`.

More: `DECISIONS.md`, `VISUAL_REVIEW.md`, `QA_REPORT.md`, `CREDITS.md`.
