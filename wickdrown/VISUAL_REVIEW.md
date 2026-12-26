# Visual reviews

How it was done: the game is started in Chromium, the bot plays, and pictures of real fights are taken at 1280x720 (and 844x390 for the phone). Every picture named here was looked at. Chromium runs without a graphics card in this environment, so the pictures show the real shaders, but say nothing about the frame rate.

The first three rounds on the slice were short cycles of "look, name what is wrong, fix, look again" and have fewer than ten points each. Rounds 8 and 9 are full lists of ten.

## Slice: the drowned village

**Round 1, first scene**
- Glove and weapon lit wrongly, much too bright → own light rig for the hands, lantern light from the correct side.
- Weapon too large → smaller, further right.

**Round 2, creatures in the fight**
- Creatures too pale, they looked like clay → darker bark, light only from lamps and rim.
- Surroundings too dark behind them → ambient and window light raised.
- The colossus floated in front of the sky → drawn into the fog with the eclipse behind its head.

**Round 3, the opening square**
- Houses were flat outlines in the first picture of the game → lanterns on the fronts, clearer air, light on the timber.

## One round for each region

**Round 4, cathedral**
- Floors too dark → brighter stone, light from the windows on the floor.
- Masonry shone like gold foil → roughness and metal values corrected.
- Open wall edges at the ruins → closed. The heart of the colossus was hidden → moved into view.

**Round 5, archive**
- Much too dark, books not readable as books → new parquet, brighter lamps, clearer haze.

**Round 6, lighthouse**
- The final boss looked small next to the lighthouse → larger, closer.
- A route over basalt columns was unclear and caught the player → steps and gaps reworked.

**Round 7, the four bosses**
- The lamp of the Tidewright burnt out the whole picture from close up → its glow falls off near the camera.
- Moving shelves, bridges and bells checked after the draw calls had been halved.

## Round 8: every arena in a real fight, ten weakest points

| # | Weak point | Result |
|---|---|---|
| 1 | Weapon and lantern flew out of the picture when frames were long (below about ten per second the springs gained energy) | springs calculated in small steps, automatic check at 60, 10 and 4 frames a second |
| 2 | The health number stood on the bright lantern, unreadable | dark ground behind the bars, outlined numbers |
| 3 | Enemies beyond the lantern light merged with the background | stronger rim light, a little more ambient light on bodies |
| 4 | The hit flash turned a body into a white cut-out | warm flash that keeps the relief |
| 5 | The arm with the lantern covered too much | lower and further left |
| 6 | Boulders looked like smooth eggs | broken faces cut into them |
| 7 | Grain too strong in dark areas | reduced by a third |
| 8 | Stair and lens room of the lighthouse sank into black | brighter ambient light in the region |
| 9 | Planets and skulls were cut by the new boulder faces | excluded, they stay round |
| 10 | The dark ground of the bars hid the fluid in the lantern | lantern raised, ground lighter |

## Round 9: the first minute on laptop and phone, ten weakest points

| # | Weak point | Result |
|---|---|---|
| 1 | "Light the lantern" was small text, easy to miss | a clear button in the colour of the flame; the whole screen still starts the game |
| 2 | Its blinking made the words pale half of the time | gentle change of size instead |
| 3 | Village too dark for a bright room | ambient light raised by a third |
| 4 | Few enemies in view during the first fight | groups start after six seconds and enter where the player looks |
| 5 | Phone: dash and flare were shown twice | only on the buttons |
| 6 | Phone: a swap button although there is one weapon | appears with the second weapon |
| 7 | Phone: weapon icon crowded by the two small icons | freed by point 5 |
| 8 | The dash hint can lie on a bright ember | accepted: the text has a dark outline and stays for several seconds |
| 9 | The name of the arena covers the middle of the view | accepted: it fades within three seconds, before enemies arrive |
| 10 | The icon of the Snapwick is plain | accepted: it is readable at 800x450, which matters more |

## Round 10: single pictures for covers and videos

Drawing the preview videos picture by picture showed faults that pass too quickly in play:

- The beam of the Burning Glass was a broad wedge right before the camera → it narrows towards the eye.
- A burning boss was covered with a pattern like a leopard's → bosses only glow faintly while they burn.
- Burning ground from the Flarepot hung in the air as a bright line when the pot burst on a body → it lies on the floor now.
- First cover: head of the colossus cut off, enemies pale, title over the lantern → camera further back, enemies as dark figures, title below. The colossus with the sun in its chest is the one focal point.
- Portrait video: hands half outside the picture → wider lens for the hands in this format.

## Round 11: finer graphics

Aim: more detail close up, without making the lower levels slower or the game too big. Looked at in all four regions, on all five levels, and at phone size.

| Seen | Done |
|---|---|
| Stones, wood and walls look flat close up | height maps with real depth in the joints, a fine grain near the eye, moss, cracks and stains |
| Bare, waxy hands | leather gloves with seams, strap and buckle, coat sleeve with buttons |
| Weapons of a few smooth bodies | rounded edges, screws, rivets, engraved bands, worn iron and brass |
| Empty floors | grass, pebbles, leaves, bones, candle stubs, pages and books, as one single draw call |
| Water and puddles shine but show nothing | they mirror the scene (High and Ultra) |
| The colossus stands before the sun without any rays | rays around its outline (High and Ultra). First try: rings and a raster in the sky, then a violet veil over everything; both gone |
| Carpet looks like cracked mud | a woven cloth with a pattern, also for banners and altar |
| Dark bars on the high walls of books | nearly all shelves are filled |
| A pale rectangle with hard edges above the Cantor | a light shaft with wrong edges, fixed |
| Dark smudges on far houses | contact shading ends before the fog begins |
| Stair steps on edges on a phone | smoothing in the last pass on Low and Very low |
| Pattern on the colossus repeats like fabric | bark at more than twice the size |
| Cover seen large: grass and splinters float in the sky | they lay on the invisible walls around the arena; each small thing now rests on a floor that can be seen, or is left out (`tests/unit/litter.test.ts`) |
| Tip of an antler cut off from the colossus | thicker twigs |

## Round 12: hands and story

Looked at in a separate picture from five sides, in the game with several weapons, and at 960x540, 390x844, 844x390 and 768x1024.

| Seen | Done |
|---|---|
| Left hand looks deformed | new: real bone lengths, knuckles in an arc, fingers of different length closed round the handle of the lantern |
| Right hand is a left hand | new: thumb on the inner side, index finger on the trigger, three fingers round the grip |
| Gloves look like bare skin | darker leather, worn knuckles, strap with buckle, folds at the cuff |
| Held upright, a phone shows almost nothing of the hands | wider view for hands and weapon there |
| Nobody learns what happened to the sun | opening scene, a sentence for each fight, a paragraph for each region, daylight at the end |
| First version of the daylight: everything white | darker sky, less fog, weaker rays |
| A strip of cloth hangs in front of the heart of the colossus far away | the heart lies in front of it |
| Upright phone: name of the goal lies over the bars | it stands below them |
| Upright phone: explanations on "How to play" lie on top of each other | rows grow with their text; `screens` now looks for it |
