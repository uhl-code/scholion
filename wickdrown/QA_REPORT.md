# QA report

State of 2026-12-26. "Pass" means that an automated check or a measurement backs it; the check is named. Everything ran in Chromium in a container without a graphics card. What that cannot show is under "Not verified".

Run the checks with `npm test` and `npm run e2e` (check names in `README.md`).

## CrazyGames requirements

### Technical

| Requirement | Result | Evidence |
|---|---|---|
| Initial download ≤ 50 MB, ≤ 20 MB for the mobile homepage | pass | about 4 MB until the title (`production`); the whole game stays below 20 MB, so it fits under any reading |
| Total ≤ 250 MB, ≤ 1500 files | pass | 18.8 MB, 101 files; `game.zip` 12.9 MB |
| Relative paths | pass | runs under a sub path (`production`) |
| Works in Chrome and Edge | Chrome's engine: pass, Edge: not run | all browser checks; Edge uses the same engine |
| Works in Safari | not verified | nothing Chromium-only is required, but it was never opened there |
| 4 GB Chromebook runs smoothly | not verified | Low level: at most 119 draw calls and 313k triangles, and Very low is cheaper still; memory about 60 MB of script heap |
| No other requests, no analytics, no CDN | pass | only the CrazyGames SDK is requested (`production`) |
| No debug access, no console output | pass | `production` |

### Gameplay and quality

| Requirement | Result | Evidence |
|---|---|---|
| At most one click to play | pass, with a scene in between | the first click starts an opening of 19 s which any key, click or tap ends; from the second time on the click leads straight into play (`story`, `touch`) |
| Legible in all iframe sizes, from 800x450 to 1920x1080 | pass | `screens`: every screen, English and German, no text below 12 px, nothing cut off |
| Mouse, keyboard and touch are complete | pass | `keys`: every key, mouse button and wheel with real events. `touch`: three fingers at once, all buttons, interrupted touch |
| Touch by device type of the platform, not by detection | pass | `sdk`, `device`: a laptop with a touch screen keeps mouse and keyboard; also when the platform answers late |
| Away from the platform (own server) the game finds out by itself | pass | `device`: phones that also report a fine pointer, an iPad, the first tap; checked with the real SDK script over the network address |
| Escape, Ctrl, Alt, Meta and function keys free | pass | read in the code: fixed list `RESERVED` in `src/app/input.ts`, also used when rebinding |
| No scrolling, no zoom, no text selection, no context menu | pass | `flow` (scrolling), `keys` (context menu), `touch` (scrolling, zoom); text selection is switched off in `style.css` |
| No fullscreen button, no links, no cross-promotion | pass | none in the interface |
| PEGI 12 | pass, own judgement | no blood, no human opponents (creatures of ash and roots that turn into embers), no swearing, drugs, alcohol, gambling; no full-screen jump scares; flashes can be reduced. The rating itself is up to the platform |
| English by default, German by locale and by hand | pass | `sdk`, `screens` |
| No crash, no dead end | pass | campaign complete on desktop and as a phone, with a reload before each encounter (`campaign-*`, `phone-*`) |

### SDK v3

| Requirement | Result | Evidence |
|---|---|---|
| Script in the head, `init` in parallel with loading | pass | `index.html`, `sdk` |
| `loadingStart` / `loadingStop` around loading | pass | `sdk` |
| `gameplayStart` / `gameplayStop` always alternate, not on focus changes | pass | `sdk` |
| `happytime` only after a boss, progress and game context reported | pass | `sdk` |
| `muteAudio` before everything else, also while playing | pass | `sdk` |
| Saves through the Data Module, `localStorage` only without the SDK | pass | `sdk` |
| Missing, disabled, throwing or silent SDK does no harm | pass | `sdk` |
| No advertisement in the Basic Launch | pass | `ADS_ENABLED = false`, no request (`sdk`) |
| On the real platform | not verified | tested against a stand-in; use the preview of the developer portal |

### Covers and videos

| Requirement | Result | Evidence |
|---|---|---|
| 1920x1080, 800x1200, 800x800 PNG, title only, no border | pass | drawn by `tools/covers.mjs`, looked at in full and small size |
| 15 to 20 s, ≤ 50 MB, silent, no cursor, no bars, cover first | pass | 1920x1080 and 1080x1620, 17.95 s, 60 fps, 43.7 and 43.6 MB, no audio track |

## Demands of the brief

| Demand | Result | Evidence |
|---|---|---|
| Medium: < 150 draw calls, < 400k triangles | pass | at most 121 calls and 333k triangles in all 20 arenas (`performance-medium`) |
| Graphics begin at Medium and follow the device, never against a chosen setting | pass, with given frame times | `adapt`, `tests/unit/power.test.ts`; on a real graphics card not verified |
| Graphics can be turned up and down | pass | five levels, resolution, frame cap, counter, Automatic (`power`, `tests/unit/power.test.ts`) |
| Everything a player needs is explained | pass | page "How to play" and hints, with the player's own keys (`help`, `tests/unit/help.test.ts`) |
| The story is told in the game | pass | opening, a sentence for each fight, a paragraph for each region, daylight at the end, English and German (`story`, `tests/unit/story.test.ts`) |
| Same game at 30, 60 and 144 fps | pass | `endless` |
| 30 minutes of endless without memory growth | pass | `endless`, simulated time: 56.2 MB after 8 minutes, 50.6 after 30, and 121 then 124 shapes on the graphics card. One run of 60 minutes: 56.4 to 58.4 MB, no growth after minute 15 |
| Lost pointer lock, refused lock, tab switch, lost WebGL context | pass | `flow` |
| Restart after death within 2 s | pass | 1.15 s fade and about 0.1 s of work |
| Sound does not clip, loudness even | pass by measurement | -13.6 to -15.3 dB, peak 0.72, no clipped samples (`sound`) |
| First encounter: almost nobody dies | pass, simulated | 0 deaths |
| A new player first dies between minutes 4 and 8 | roughly, simulated | usually at the first boss or shortly before |
| First boss: 2 to 3 attempts | pass, simulated | 1.4 to 2.3 deaths |
| **Encounters of 2 to 4 minutes, 60 to 90 minutes in all** | **missed** | simulated players need 1 to 3 minutes per encounter and 35 to 50 minutes of fighting in all. People explore, read and choose upgrades, so expect somewhat more. See `DECISIONS.md` |

## Cost of the graphics levels

Time per picture in software drawing, median of four arenas, in milliseconds. The absolute figures mean nothing for a real device, only the comparison with the version before the finer graphics does.

| Level | Before | Now |
|---|---|---|
| Very low | – | 53 to 76 |
| Low | 52 to 77 | 67 to 102 |
| Medium | 106 to 205 | 115 to 234 |
| High | 127 to 226 | 201 to 346 |
| Ultra (never chosen by itself) | – | 277 to 627 |

The finer graphics make Low about 30 percent, Medium about 15 percent and High about 50 percent more expensive. Very low costs about what Low did before, and Automatic steps down to it when needed.

## Trailer

`submission/trailer/wickdrown-trailer-30s.mp4`: 30.0 s, 1920x1080, 60 fps, about 40 MB, with sound (-14.5 LUFS, no clipping by measurement). Drawn from the game on High. Not for the video field of the form, which wants silent videos of 15 to 20 s.

## Not verified

- **Frame rate.** There was no graphics card. Draw calls and triangles are within the budget, but 60 fps on the reference devices is not proven. The game chooses its quality by itself and lowers the resolution when it gets slow.
- **Sound by ear.** Loudness and clipping are measured; nobody has listened to it.
- **Real phones and tablets, Safari and iOS.** Touch was tested with simulated fingers in Chromium.
- **Fun and difficulty.** The numbers come from simulated players.
- **The name.** Searched on the web only, not in trademark registers.

## Known limitations

- Held upright, the game runs and fills the screen, but it is made for landscape.
- Without storage (private windows in some browsers) progress lasts for one visit.

## Reviewer pass: five reasons to reject the game or to leave in the first minute

1. **On a phone nothing reacts.** The touch layer let all touches through to the picture behind it: no walking, no looking. The bot had hidden it, because it goes past the input. Fixed; `touch` and `keys` now use real events for every action.
2. **The game locks me in.** In the second encounter one could dive below the wall of a house at low water and never got out. The walls go deep into the ground now, and whoever stands anywhere without a way out is brought back after two seconds. 2700 attempts at that wall and 240 further fights: none left.
3. **I do not see what to click, and it is too dark.** The start was a small line of text over a dark village. It is a large lit button now, and moonlight, windows and lanterns make the houses readable.
4. **Nothing happens at first.** The first enemies came late and one at a time. They now come from the water within seconds, where one is looking.
5. **The phone screen is cluttered.** Dash and flare were shown twice and the swap button had no use with one weapon. Both are gone; the buttons that remain have a clear distance.

Found in the same pass: pressing pause twice quickly led back into the pause, and a late pointer lock could start the game although the window had lost the focus (both fixed, checked in `flow`).

## Ten minutes by hand

### Laptop (5 minutes)

1. Start as described in `README.md` (a private window counts as a first visit). Click the button: is the opening clear, and does any key end it?
2. Walk, look, shoot, dash with Shift, flare with the right button. Does the mouse feel direct?
3. Play the first encounter. Is it bright enough? Does it stay smooth?
4. **Listen**: do shots, steps and music fit together? Is anything shrill or too loud?
5. Press Escape: the game pauses. Click "Resume".
6. Switch to another tab and back: one click continues.
7. Settings, "Picture": switch on the counter and go through the five levels with − and +. Which is the highest that stays smooth? Back on Automatic: does it settle at about the same after two fights?
8. Reload the page: does the title offer to continue?

### Phone or tablet, landscape (5 minutes)

1. Open the address with `?useLocalSdk=true`.
2. Left thumb walks, right thumb looks, both at once. Does the lantern fire by itself when you aim at an enemy?
3. Dash, jump and flare with the buttons. Can you reach them?
4. Turn the ringer on: is there sound after the first tap? (iPhone and iPad above all)
5. Lock the phone, unlock it: one tap continues, with sound.
6. Play until the first upgrade. Can you read everything? Does the phone get hot or slow?
7. Settings, "Touch": move a button, and check that it stays there.
