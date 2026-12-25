# Build a complete, submission-ready 3D browser shooter for CrazyGames

You are the entire studio: creative director, gameplay programmer, technical artist, sound designer and QA lead. Build a finished, polished, dark and eerie first-person shooter that runs in the browser on desktop and mobile, and package it for submission to CrazyGames.

## How to work

- Work autonomously until everything under "Definition of done" is true. Do not ask me questions. When something is open, decide, note the decision in `DECISIONS.md`, and continue.
- Do not stop at a prototype, a plan, or a "you could now add...". No placeholders, no TODOs, no stubbed features, no menu entries that lead nowhere.
- First write `PLAN.md` with milestones, and keep `PROGRESS.md` current after every milestone, so that you can resume from these files if your context is compacted. Re-read this file at the start of each milestone. Commit to git after each milestone.
- Priority order when goals conflict: (1) feels great to play, (2) stable frame rate and no bugs, (3) variety, (4) visual fidelity, (5) amount of content. If you must cut, cut content count, never polish.
- Before coding, read the current official docs, because they override anything in this file that is out of date:
  - https://docs.crazygames.com/requirements/technical/
  - https://docs.crazygames.com/requirements/gameplay/
  - https://docs.crazygames.com/requirements/quality/
  - https://docs.crazygames.com/requirements/game-covers/
  - https://docs.crazygames.com/sdk/intro/ plus the `game`, `user`, `data` and `video-ads` pages
  - https://docs.crazygames.com/resources/crazygames-app/

## The game

**Pitch:** The sun has gone out. You are the last lamplighter, carrying a living lantern through a drowned, fog-choked world to rekindle it. Your light is your ammunition, your sight and the thing that attracts what hunts you.

**Name:** Invent five original names, search the web to rule out existing games with the same or a similar name, and pick the best free one. Setting, creatures, story and visuals must be original. Do not imitate an existing franchise.

**The hook: one resource, three meanings.** The lantern holds Light from 0 to 100.
- Shooting spends Light. Destroyed enemies release embers that flow back when the player moves close or dashes through them, so aggression is rewarded and hiding is not.
- High Light: you see far, but dangerous enemies notice you and are drawn to you.
- Low Light: the world closes in, but your shots deal bonus damage. Playing in the dark is a risky, powerful choice.
- No dead ends: Light slowly recovers to a small minimum, and the basic weapon always has a weak free shot.

Players must understand this within the first 60 seconds by playing, not by reading.

**Feel:** Fast, precise and weighty. Dash with brief invulnerability, jump with coyote time and input buffering, generous hitboxes. Every shot has recoil, muzzle light that illuminates the room, tracer, impact particles, hit marker, layered sound and a tiny hit-stop on kills. Include a screen-shake slider and a reduced-flashing option.

**Mood:** Creepy through anticipation: silhouettes at the edge of the light, sounds behind you, things that were not there a moment ago. Epic through scale: a colossal creature is visible on the horizon from the first level, comes closer in each region, and is the final boss.

### Content

**4 regions**, each with its own palette, architecture, music, environmental mechanic and boss:
1. *The Drowned Village*: fog, flooded streets, rising and falling water.
2. *The Bell Cathedral*: vertical arenas; shooting the bells stuns enemies but wakes others.
3. *The Shifting Archive*: rooms rearrange themselves in the dark, light bridges appear only when lit.
4. *The Black Lighthouse*: a rotating beam of darkness sweeps the arena, broken gravity, the finale.

**4 to 5 encounters per region plus the boss, each about 2 to 4 minutes.** Use at least 7 different encounter types and never the same type twice in a row, for example: hold a beacon, light several beacons in any order, hunt an elite that hides among normal enemies, flee from something you cannot kill, a blackout where you navigate by sound, defend a moving light, cross a collapsing structure under fire.

**10 enemy types that demand different behavior**, not re-skins with more health:
- Husk: slow melee crowd
- Stiller: moves only while you are not looking at it
- Moth: flying swarm that dives at the brightest thing
- Chorister: stationary singer that strengthens others, found by ear
- Lurker: crawls on walls and ceilings, only its eyes are visible
- Warden: shielded in front, vulnerable lamp on its back
- Mirebringer: throws pools of darkness that drain Light
- Thief: steals Light and runs; catch it to get double back
- False Lantern: looks like a pickup until you come close (always with a fair visual tell)
- Shepherd: huge charger that can be baited into walls or other enemies

**4 bosses** with 3 phases each, readable telegraphs, and a mechanic that tests what the region taught.

**6 weapons** with clearly different rhythm: reliable sidearm, close-range scatter, continuous beam, chaining arc, lobbed flare that also lights the area, charged piercing shot. Carry two at a time.

**Upgrades:** after each encounter choose 1 of 3. At least 30 in total, and at least 12 must change how you play instead of adding percentages (for example: dash ignites enemies, embers orbit you as a shield, darkness reloads your weapon). Design for combos.

**Replayability:** permanent unlocks between runs, an endless mode after region 1, a daily challenge seeded by the UTC date, local best scores, and about 15 achievements. No loot boxes, slot machines or anything resembling gambling.

### Difficulty: demanding but fair

- Three difficulty levels, changeable at any time. "Normal" is the reference.
- Targets on Normal: almost nobody dies in the first encounter; a typical new player first dies between minutes 4 and 8; the first boss takes about 2 to 3 attempts; a first full playthrough takes 60 to 90 minutes.
- Death costs little time: restart at the current encounter within 2 seconds, upgrades kept.
- Every attack is telegraphed by both sound and visuals. Enemies outside the view must announce themselves before damaging the player. No unavoidable damage.
- Limit how many enemies may attack at the same time, and use a subtle director that adjusts pacing and ember drops, never enemy health.

## Visual target

Aim for the look of a high-end stylized indie game: cohesive, atmospheric and dense. Photorealism is not the goal; strong art direction is. Darkness, fog and light do most of the work.

- **Stack:** TypeScript (strict), Vite, current stable three.js with `WebGLRenderer` (WebGL2) for the widest compatibility, `three-mesh-bvh` for collision and raycasts. Avoid other heavy dependencies.
- **Environments:** modular kits built in code with bevels, trims, wear and asymmetry, never bare boxes. Use CC0 PBR textures (for example ambientCG or Poly Haven), compressed, and log every asset with source and license in `CREDITS.md`. If downloads are blocked, generate textures procedurally. Never use assets with unclear licenses.
- **Creatures:** original designs built in code from custom geometry, with skeletal or shader-based procedural animation (foot placement, breathing, twitching, anticipation, hit reactions). They should read as unsettling silhouettes first. They must not look like primitives stuck together.
- **First-person view:** a detailed lantern and weapons with sway, bob, recoil, reload and swap animations.
- **Lighting:** baked or vertex ambient occlusion, warm lantern light against cold surroundings, height fog, light shafts, dust, drifting ash, water reflections (cheap approximation), decals, bloom, vignette, subtle grain, filmic tone mapping and per-region color grading.
- **Enemy defeat:** enemies burn away into embers and ash with a dissolve shader.
- **UI:** minimal, diegetic where possible (the lantern shows Light), one distinctive bundled typeface, consistent icon set drawn by you as SVG. No default-looking buttons and no emoji.

## Audio

Create sound with the Web Audio API: synthesized or CC0 samples, positional audio with distance filtering, reverb per region, at least 3 variations for frequent sounds, and adaptive music in layers that follows tension. Balance loudness and add a limiter. Separate sliders for master, music and effects.

## Performance

Reference devices: a laptop with an Intel Core i7-1255U and integrated Iris Xe graphics (60 fps at 1080p, High or Medium), a 4 GB Chromebook (stable 30+ fps, Low), a Samsung Galaxy S21 FE (60 fps) and an iPad Air (60 fps).

- Low, Medium and High presets, chosen automatically by a short measurement during the opening, plus dynamic resolution scaling. Cap the device pixel ratio.
- Budget on Medium: under 150 draw calls and 400k triangles per frame. Use instancing, merged static geometry, culling, LODs, and texture atlases.
- Keep the number of active lights constant (a fixed pool, unused lights at zero intensity), because changing the count recompiles shaders. Compile all materials and warm up effects before an encounter begins, so that nothing stutters on first use.
- Allocate nothing per frame in hot paths; pool projectiles, particles, enemies and audio nodes. Dispose of GPU resources between regions, and handle WebGL context loss.
- Simulate at a fixed timestep with render interpolation, so that the game behaves identically at 60, 144 and 165 Hz.

## CrazyGames requirements

**Content**
- PEGI 12: no blood, no gore, no dismemberment, no realistic violence against humans, no swearing, no drugs, alcohol or gambling. All enemies are clearly non-human. Dread is welcome, but keep it suitable for ages 13+. Avoid cheap full-screen jump scares.
- English is the default. Also provide a careful German translation, chosen through the SDK's `locale`, with a manual switch.
- No external links, no cross-promotion, no custom fullscreen button (the platform provides it).

**Loading**
- Initial download until first gameplay: 12 MB target, 20 MB absolute maximum. Total build under 45 MB and under 300 files. Load region 1 first and stream the rest in the background.
- Playable in under 10 seconds on an average connection. Relative paths only (`base: './'` in Vite). Everything is bundled locally except the SDK script. No CDNs, no analytics, no web-font requests.

**First minute**
- New players land directly in gameplay: one click or tap at most, over the live 3D scene, no main menu first. The opening is a skippable interactive tutorial with key or gesture icons and almost no text. The player fires within 15 seconds and sees something impressive within 60. Returning players can continue with one click.

**Desktop controls**
- Pointer Lock with raw input where supported. Losing the lock pauses the game. Handle a rejected re-lock after Escape gracefully with a "click to resume" overlay.
- WASD and arrow keys, using `KeyboardEvent.code` so that AZERTY and QWERTZ work, with labels that match the user's layout where available. All keys are rebindable.
- Do not bind Escape, Ctrl, Alt, the Meta key or function keys; Ctrl+W would close the tab. Use Shift to dash and P or Tab to pause. Prevent page scrolling by Space and arrow keys.

**Mobile controls**
- Landscape. Floating movement stick on the left, look area on the right, large buttons for dash and weapon swap, optional auto-fire when aiming at an enemy (on by default) and tuned aim assist. Sensitivity and button positions are adjustable.
- Decide on touch controls with `SDK.user.systemInfo.device.type`, never with touch detection, because many laptops have touchscreens.
- Full multi-touch, no text selection, no magnifier, no context menu, no pinch or double-tap zoom. Keep the HUD inside the SDK's `--safe-area-inset-*` CSS variables.
- Resume the `AudioContext` from a user gesture after iOS interrupts it.

**Display**
- Works and stays legible at 800x450, 821x462, 907x510, 1077x606, 1216x684, 1280x720, 1366x768, 1536x864 and 1920x1080 at a device pixel ratio of 1. Text is never smaller than 12 px at 800x450. React to resizing instantly.

**SDK v3**
- Load `https://sdk.crazygames.com/crazygames-sdk-v3.js` in the head, `await window.CrazyGames.SDK.init()` during loading, in parallel with assets. Put everything behind one adapter that never throws and falls back cleanly if the SDK is missing or `environment` is `disabled`.
- `loadingStart/loadingStop` around loading. `gameplayStart` when the player gains control, after resume and after respawn; `gameplayStop` on pause, menus, upgrade choices and death. Never call either twice in a row, and do not call them on focus changes.
- Respect `game.settings.muteAudio` above in-game audio settings, including live changes.
- `happytime()` only after a boss is defeated. Report progress with `reportGameCompletedPercentage` and set `setGameContext` per encounter.
- Save everything through the `data` module, with versioned saves and migration, and `localStorage` only when the SDK is unavailable.
- Prepare midgame and rewarded ads in the adapter behind `ADS_ENABLED = false`, following the ad docs. While it is false, no ad-related button is visible, because ads are not allowed during Basic Launch.

**What success looks like:** the platform evaluates average play time (10+ minutes), day-1 retention (10 to 15 %) and the share of visits that reach one minute of play (80 %+). Let these goals guide pacing, saving, unlocks and the first minute.

## Build order

1. **Foundation:** project, SDK adapter, input, player controller, collision, renderer with presets, automated tests.
2. **Vertical slice:** the opening, one arena, one weapon, three enemies, one upgrade choice, final-quality art and audio. Do not continue until this alone is fun and looks impressive.
3. **Visual review:** take screenshots at several moments, look at them critically as a demanding art director, list the ten weakest points, and fix them. Do at least three rounds here, and at least one after each region.
4. **Content:** region by region, each completed to final quality before the next. Define enemies, weapons, upgrades and encounters as data.
5. **Meta layer:** unlocks, endless mode, daily challenge, achievements, settings.
6. **Balancing and QA**, then **submission package**.

## Testing

- Run the production build with Playwright and take real screenshots, on desktop and with an emulated phone. Look at the images yourself. Never claim that something looks good without having looked at it.
- Write a bot that plays through a debug API: it must finish the entire campaign, and its results for deaths, duration and Light levels feed your balancing. A bot does not feel fun, so also judge every encounter against the design goals above.
- Automated checks: complete campaign without console errors, 30 minutes of endless mode without memory growth, identical simulation at 30, 60 and 144 Hz, save and reload at every stage, all listed resolutions, missing SDK, muted audio, lost pointer lock, lost WebGL context, tab switching.
- Headless browsers often render in software, so their frame rate is meaningless. Check draw calls, triangles and script time there, and measure fps in a visible window with GPU acceleration if one is available. Report honestly what you could not measure.
- Remove the debug API and console output from the production build.

## Deliverables

- Clean source code with `README.md` (start, build, test, and how to open the game on a phone in the same Wi-Fi; append `?useLocalSdk=true` there, because the SDK is disabled outside localhost).
- `submission/game.zip` with `index.html` at the top level.
- `submission/covers/`: 1920x1080, 800x1200 and 800x800 PNG. Composed key art rendered from the game's own assets with one clear focal point and the title in a stylized font, readable at small size. No other text, no borders, no logos, not a plain screenshot.
- `submission/videos/`: silent 15 to 20 second previews in 1920x1080 and 1080x1620, rendered frame by frame at 60 fps. They start with the cover image, show the best moments of all regions, and contain no cursor, no black bars and no promotional text.
- `submission/METADATA.md`: title, short and long description, controls, category, tags, plus a reminder to enable the Data Module under "Progress Save" in the submission form.
- `QA_REPORT.md`: every CrazyGames requirement with pass or fail and evidence, known limitations, and a 10-minute checklist for my manual test on a laptop and a phone.

## Definition of done

- [ ] The campaign is playable from the first click to the ending, on desktop and mobile, without errors.
- [ ] All content above exists in final quality, or deliberate cuts are justified in `DECISIONS.md`.
- [ ] All automated checks pass on the production build.
- [ ] Size, loading, PEGI 12 and SDK requirements are verified in `QA_REPORT.md`.
- [ ] At least three documented visual review rounds have been completed.
- [ ] The submission folder is complete.

Before finishing, play the role of a skeptical CrazyGames reviewer who sees dozens of games per day. Write down the five most likely reasons to reject this game or to leave it within the first minute, fix them, and only then report back. Write the final report to me in German: what was built, what you could not verify, and how I start the game.
