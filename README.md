# Tie Fighter

[![Game Status](https://img.shields.io/website?url=https%3A%2F%2Ftie-fighter.mattsanders.org&up_message=online&down_message=offline&label=game%20status)](https://tie-fighter.mattsanders.org)
[![Visits](https://img.shields.io/endpoint?url=https%3A%2F%2Ftie-fighter.mattsanders.org%2Fbadges%2Fvisits.json)](.github/workflows/visits-badge.yml)
[![CI](https://github.com/sandman45/TieFighter/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/sandman45/TieFighter/actions/workflows/ci.yml)
[![Deploy](https://github.com/sandman45/TieFighter/actions/workflows/deploy.yml/badge.svg?branch=master)](https://github.com/sandman45/TieFighter/actions/workflows/deploy.yml)

A Star Wars TIE Fighter browser game: a Three.js (WebGL) client with
single-player campaign missions and a Socket.IO-based multiplayer mode,
backed by a small Node/Express real-time server.

Built starting from [PierfrancescoSoffritti's Configurable Three JS App
template](https://github.com/PierfrancescoSoffritti/configurable-threejs-app) —
check it out, he's done an amazing job.

* early version

![Tie Fighter Game](tie-fighter-game.gif)

* latest version

![Tie Fighter Game](tie-fighter-game-2.gif)

### Play it here: https://tie-fighter.mattsanders.org

or run it locally:

## How to start

### Install

This repo has two independent npm packages, `server/` and `webGL/`. Install
both from the repo root:

```
npm run build
```

On Windows you can also just double-click/run `install.bat`, which does the
same thing.

Create a `.env` file in `server/src/` (gitignored, not committed):

```
WEB_SERVER=3000
```

Add `MISSION_FILES=1` to it as well if you want the mission builder (below)
to write the missions you save into the repo (`webGL/missions/`). Leave it
out anywhere else: the live site never has it, so there a save stays in the
browser.

### Launch the server

From the repo root:

```
cd server/src
node main
```

The server must be started from inside `server/src` — it resolves the
`webGL/` static assets relative to its own directory.

In WebStorm you can instead just right-click `server/src/main.js` and
choose "Run".

The game will be available at `http://localhost:3000/` (or whatever port
you set `WEB_SERVER` to).

### Pilot record

The first thing you'll see is a pilot terminal (modeled on the original TIE
Fighter's pilot record screen) — name your pilot, pick a portrait, and it
tracks Rank/Score/Missions Flown as you play. Pilot data is stored in your
browser's `localStorage`, so it's local to that browser/device (no accounts,
nothing sent to the server) — you can keep multiple pilots and cycle between
them with the arrows. It is the original's registration hall, rebuilt: your record is on the
desk's two screens, under its keeper's eye. Hit **CONTINUE ►** (or the guarded door) to go through to the main menu: the concourse of a Star Destroyer, rebuilt after the original's, where each door is a part of the game.

### The campaign

The prologue (flight training at Skystrike Academy) and the original's 13
battles, each from the original's own mission files: Battle 1, *The Aftermath
of Hoth*, is built; Battle 2, *The Sepan Civil War*, has all five of
its missions (*Respond to S.O.S.*, *Intercept Attack*, *Rescue War Refugees*,
*Capture Enemies* and *Guard Resupply*; the battle shows as COMING SOON for now, and Settings → DEVELOPER → ALL MISSIONS OPEN plays it; the last three are held back on their own as well until they have been flown by hand), where two Sepan peoples,
the Dimok (blue) and the Ripoblus (amber), fight each other as well as you, and
a side at peace with you can turn on you mid-mission. The missions after Red
Alert are laid out at about twice the original's distances, as craft here fly
faster for their size. The enemy gets better as the campaign goes on: novices
at the academy and in Battle 1, officers in Battle 2, up to top aces by the
last battles. As in the original, a flight officer gives Battle 1's briefings and an
agent of the Secret Order the Emperor's secret orders, on the SECONDARY OBJECTIVES
page. See [RULES.md](RULES.md) for how sides, withdrawals, distances,
the pilots' ranks and the rest work.

### Sound effects

The game uses the original's own sound effects (LucasArts'): the menus' clicks and doors, the
cockpit's beeps (recharge rates, throttle, ion cannons, targeting), lock tones, the missile warning,
lasers, ion cannons, turbolasers, missiles and torpedoes, hits, explosions, hyperspace and
fighters going past. They are in `webGL/assets/original-sounds/`, taken from TIE Fighter CD (1995) by:

```
python tools/sounds-from-original.py --game "D:/Games/Star Wars - TIE Fighter CD (1995)"
```

It needs only Python, and is only run again when a sound is added. Without the files the
game plays its own sounds, and the menus and cockpit keys are silent.

The same command takes the line the officer at the pilot screen's desk speaks
(`webGL/assets/original-voices/`).

### Cutscenes

The original's opening, and its cutscene after Battle 1 (Harkov's offer to the
Rebellion), can be played remastered, once you have made them from your own copy of
TIE Fighter CD (1995):

```
python tools/cutscene-from-original.py opening --game "D:/Games/Star Wars - TIE Fighter CD (1995)" --esrgan DIR --fluidsynth EXE
python tools/cutscene-from-original.py harkov --game "D:/Games/Star Wars - TIE Fighter CD (1995)" --esrgan DIR --fluidsynth EXE
```

It needs Python with numpy and Pillow, ffmpeg, the
[Real-ESRGAN ncnn-vulkan](https://github.com/xinntao/Real-ESRGAN/releases) portable build
and, for the music, [FluidSynth](https://github.com/FluidSynth/fluidsynth/releases)
(Windows only, as it plays with Windows' own instruments). The result goes to
`webGL/cutscenes/`, which git ignores: the art and voices are LucasArts', so they
aren't in this repo or on the live site, and the game skips a cutscene it doesn't
have. Harkov's plays after the debrief when the battle is first finished, the opening
the first time the game is opened in a browser (Esc, Space, Enter or SKIP ends either),
and both again from the campaign screen: WATCH OPENING on the galaxy map, and Harkov's in the
battle's mission list, below the last mission, once you have finished the battle (neither shows if it isn't on your
computer). Settings → DEVELOPER → CUTSCENE lists them all: pick one and PLAY, finished or not.

The prologue has two of our own, made with the game's ships and music, so the live site has
them too: a pilot's arrival at Skystrike Academy, before their first training mission, and
the graduation, after the last debrief, with the pilot's name and their wings. A
distinguished graduate (every academy bonus goal met) gets gold ones, a guard of honour flown
by the instructors, and a visit from the Executor, even if the last goal is met after graduating. Once seen, both are in the prologue's mission list, the arrival above the missions and the graduation below:
pick one and WATCH plays it again.

The opening's space shots (the fleet at Coruscant, the armada, the launch, the attack on
the Rebel platform and the chase) are built again in 3D with the game's own ships, timed to the
original's sounds, and so are the Emperor's palace on Coruscant and the title; the Emperor,
Vader, Thrawn and the cockpit are the original's art, upscaled (but for the Emperor's eye, painted anew). Three things differ from the original on purpose: Coruscant seen from space is a
city planet, where the original drew a blue ocean world, the Super Star Destroyer is
twelve times a Star Destroyer's length, where the original had about five, and the full title comes sooner. Who fires at whom is listed in
`webGL/js/cutscene/gunfireTimes.js`; run the tool again after changing it, as it lays the sounds.

Both are shot as a film is, in widescreen, with focus and close-ups. In the arrival the shuttle sets down in a landing bay, and the cadets walk down its ramp to where Instructor Goran is waiting. The graduation is in Skystrike's own hangar; two more Imperial ones are ready to set scenes in, a Star Destroyer's landing bay and a hall where TIEs hang, ours
from nothing (`tools/imperial-hangars.py`): Settings → DEVELOPER → CUTSCENE has a walk round each. The shuttle's landing legs and
boarding ramp are ours too (`tools/shuttle-gear.py`).
[`docs/hangars.md`](docs/hangars.md) is how they, the main menu's concourse and the pilot screen's registry were built, and how to make more.

[`docs/cutscenes.md`](docs/cutscenes.md) is how to make the next one, and which are left.

### Mission builder

Settings → DEVELOPER (click the SETTINGS title five times quickly to show it)
→ **MISSION BUILDER** lays out a mission of your own:

- **the map**: a top-down view of the battle area with every craft, which you
  can drag to move. The bar beside the map sets the height. Shift-click adds a
  waypoint to the picked craft's route or patrol, and alt-click removes one.
  (In missions and WATCH, the log says who destroyed each craft.)
  Shift-click on a nav buoy (or FLY TO… in the craft's orders) makes it fly
  to that buoy, wherever it is.
  The 3D preview shows it all as it will look, the sun and engine glow
  included. Drag the edges between the panels to resize them (double-click
  an edge to put it back); the sizes are kept for next time.
- **the tabs**:
  - MISSION: title, ending (the ship to dock with, or a jump home), map size.
  - ENVIRONMENT: the sun's colour, bearing and elevation (or drag the ☀
    round the map's rim); planets, near or far in the distance.
  - CRAFT: add a flight group or a nav buoy, and give each craft its side,
    skill, warheads, orders (patrol, dogfight, hunt, attack, disable, board,
    rearm, fly with a leader, fly to nav points), when it arrives and when it
    withdraws. Any of these events can wait on REACHED A NAV POINT: craft
    coming within a range of a nav buoy (or, with no buoy picked, getting to
    the end of their route). A fighter that withdraws can fly home and dock
    with a Star Destroyer, frigate or carrier of its side instead of jumping
    out: TIEs, which have no hyperdrive, always do. It goes to the one you
    pick, else the one it launched from, and to the nearest other if that
    one is destroyed. A Star Destroyer, frigate or carrier has a FIGHTERS
    section: LAUNCH A FLIGHT FROM IT adds TIEs that launch from under it 5 s
    after it arrives, RECALLS THEM WHEN calls them all home, and JUMPS OUT
    ONCE ABOARD sends it away once every one left is aboard or destroyed. So
    an ISD can jump in at a set time, put out its TIEs, take them back and
    leave.
  - OBJECTIVES: the primary goals (destroy, protect, inspect, capture, escort,
    arrive, keep, survive for a time), and the secondary and bonus ones.
  - EVENTS: truces and the radio.
  - BRIEFING: the officer, and the briefing's pages.
- **AUTO**: on by default for the briefing and the radio, which are then
  written from what you built (the map, the plan, the pages, arrivals,
  losses, "Primary objectives complete"). Switch it off to write your own.
- **CLONE** starts from any mission in the game. **EXPORT** / **IMPORT** move
  one between browsers as a .json file. The line at the bottom says what
  would keep it from flying.
- **TEST FLY** saves it and goes to its briefing. After the mission you come
  back to the builder.
- **WATCH** saves it and runs it with nobody flying, seen from above like a
  strategy game. Your craft is flown by the computer (★ in the list). You can:
  - **move the camera**: drag or WASD to move over the map, right-drag or Q/E
    to turn and tilt, and the wheel or Z/X to zoom toward the pointer;
  - **follow a craft**: click a craft (or its row in the list) to see its hull,
    shields, what it's doing and what it's after. F or a double-click follows
    it, and N goes to the next;
  - **set the pace**: SPACE holds the battle, and 1-4 run it at 1×, 2×, 4× or
    8×. The bar shows the goals, and the log shows the radio, arrivals and
    losses (who got whom).

  Esc goes back to the builder.

Saved missions are kept in the browser, and in `webGL/missions/` when the
server has `MISSION_FILES=1` (commit them to ship them). They're listed under
**CUSTOM MISSIONS** on the campaign's galaxy map (their own system, left of the core, each mission with a scene of its own ships behind the list), and they never count toward
the campaign or your service record.

### Model viewer

**MODEL VIEWER** on the main menu shows every craft in the game on a
turntable, grouped by kind (starfighters, shuttles and transports, freighters
and cargo, capital ships, stations and mines, and an Imperial officer, a
cadet and a TIE pilot, who salute), with its numbers: hull,
shields, speed, agility, size class, hyperdrive and warheads. Drag to turn
and tilt it, use the wheel to zoom, and step through the craft with ◄ ► (or
the arrow keys) or the list.

### Controls

- **Mouse** — move to steer (no need to hold a button), left click to fire
  lasers (they drain a charge that the laser power setting refills)
- **Right mouse** — launch a warhead (concussion missile or proton torpedo,
  if your craft carries any) once the lock completes; not inside 50 of a
  fighter or 150 of a big ship
- **W / S** (or **+ / -**) — throttle up / down
- **Q / E** — roll
- **T / Y** — next / previous target
- **R** — target the ship nearest the centre of your view
- **I** — target the nearest warhead homing on you (else the nearest enemy one)
- **F9 / F10** — laser / shield power (0–4, as in the original: above 2
  recharges, below drains, and each step costs or gives speed). The ship status
  shows each setting on its bar: ▲▲ / ▲ charging (the bar glows and pulses),
  ■ holding, ▼ / ▼▼ draining (it dims and flickers), and ENG the top speed
  the settings leave you
- **G** — dock (when near a friendly ship that accepts docking), or hyperspace
  home in a mission with no ship to dock with
- **X** — lasers or ion cannons (blue bolts), in a craft that has both (the Assault Gunboat)
- **F8** — the flight tuning panel, once Settings → DEVELOPER → FLIGHT TUNING is on
  (the DEVELOPER panel is hidden: click the SETTINGS title five times quickly to
  show it; it also has ALL MISSIONS OPEN, for playing any built mission in any
  order, and the briefing's layout, WIDE or CLASSIC)
- **The debrief** keeps the mission's statistics, as the original's did (ships
  destroyed, and by you; ships lost; ships captured): the mission time, enemy
  craft destroyed, escaped, captured and disabled, friendly craft lost (and
  which), your kills and hits, then every craft that scored with its kills,
  hits landed and fate, and, opened, every craft in the battle by side. If you
  were lost it says how: who shot you down and with what, the ship you ran
  into, or that you were stranded with your mothership gone
- **Esc** — pause menu, with the mission's objectives as they stand: the
  primary objectives with their progress, then how to end the mission, and
  each secondary and bonus goal done, failed or still to do

Over the ship status, the threat lights warn of who is after you: **LOCK** while
an enemy tries for a missile lock ("An enemy craft is attempting missile lock",
as the original says it, with a beep), **MISSILE** with one homing in (press I to
target it), **IN SIGHTS** with an enemy fighter's guns on you in range, and
**ON TAIL** with one behind you; each threat is ringed on screen, or pointed to
at the edge.

### Testing

Install the test tools once, from the repo root:

```
npm install
```

Then:

```
npm test
```

This runs two sets, both on Node's built-in test runner:

- `npm run test:unit` — the game's own code (craft and weapon numbers,
  controls, lasers and warheads, AI ships, objectives, HUD), run directly in
  Node without a browser. Takes a few seconds.
- `npm run test:server` — starts the real server on a scratch port and talks
  to it over HTTP/Socket.IO the way a browser would.

The menus are tested in a real browser with Playwright:

```
npm run test:e2e
```

It boots its own server on a scratch port, so you don't need the dev server
running. No automated test flies a mission: play one after changing how
something looks, a model, or the code that puts a mission together.

## Tools

`tools/texture-from-isd.py` textures an untextured ship model (an STL
converted to .glb, say) with the ISD model's own plating: deck panels on
surfaces facing up or down, the trench's machinery and lit windows on the
walls, baked into one set of colour, normal and emissive maps. The VSD and
the escort carrier were made with it. It runs in Blender (4.2 or later),
from the repo root:

```
blender -b --factory-startup --python tools/texture-from-isd.py -- IN.glb OUT.glb --tile 4 --preview preview
```

`--tile` sets the panels' size in the model's units; the script's own
comments say how to choose it, and the other options.

## Model credits

These models are used under CC BY 4.0 (the Z-95, Corellian Gunship, Heraklon-class Transport and Ministry-class Shuttle with their materials made brighter and less metallic too):

- "[Star Wars: Alpha-class Xg-1 Star Wing](https://sketchfab.com/3d-models/star-wars-alpha-class-xg-1-star-wing-b07306d348a44991ae7d0bbcff95fe90)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/gun-boat/star_wars_alpha-class_xg-1_star_wing.glb`)
- "[Star Wars: CR-90](https://sketchfab.com/3d-models/star-wars-cr-90-60e26a508ca84126b30f01461f60086e)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/corvette/star_wars_cr-90.glb`)
- "[Star Wars: XQ6 Platform](https://sketchfab.com/3d-models/star-wars-xq6-platform-54fa4ea052e64dcf9caba6e91db9612e)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/platform-space-station/star_wars_xq6_platform.glb`)
- "[Star Wars: GR-75 Medium Transport](https://sketchfab.com/3d-models/star-wars-gr-75-medium-transport-071b158d02c044ee9b431aeb28b85b6a)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/transport/star_wars_gr-75_medium_transport.glb`)
- "[Star Wars: Nebulon B Frigate](https://sketchfab.com/3d-models/star-wars-nebulon-b-frigate-1986f7b0dee647b3b2374eb80dbd1faf)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/frigate/star_wars_nebulon_b_frigate.glb`)
- "[Star Wars: BFF-1 Bulk Freighter](https://sketchfab.com/3d-models/star-wars-bff-1-bulk-freighter-2131f750afff479588a46321d17ee25f)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/freighter/star_wars_bff-1_bulk_freighter.glb`)
- "[Star Wars: YT-2400 Light Freighter](https://sketchfab.com/3d-models/star-wars-yt-2400-light-freighter-ccd2749df33641fba7a5326500abdbfb)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/lite-freighter/star_wars_yt-2400_light_freighter.glb`)
- "[Arquitens-Class Light Cruiser](https://sketchfab.com/3d-models/arquitens-class-light-cruiser-802fa70fb8cd46f5b741cb6b99f66229)" by [A308 Digital](https://sketchfab.com/A308), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/light-cruiser/arquitens-class_light_cruiser.glb`; packed into one file with smaller textures)
- "[Star Wars: Z-95 Headhunter](https://sketchfab.com/3d-models/star-wars-z-95-headhunter-d2a5c2dfccbd445e8ec9bbee3e216b33)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/z-95/z-95.glb`)
- "[Star Wars: Corellian Gunship](https://sketchfab.com/3d-models/star-wars-corellian-gunship-b3a5c7c7d60c4bcfb74f54794c803645)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/mod-corvette/mod-corvette.glb`, standing in for the modified corvette; fewer triangles)
- "[Star Wars: Heraklon-class Transport](https://sketchfab.com/3d-models/star-wars-heraklon-class-transport-c1d686a791194ab680524094813cde17)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/modular-conveyor/modular-conveyor.glb`, standing in for the modular conveyor; fewer triangles)
- "[Star Wars: Ministry-class Shuttle](https://sketchfab.com/3d-models/star-wars-ministry-class-shuttle-07051f10a58e48c087e433d50e0e7d29)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/civilian-shuttle/civilian-shuttle.glb`, for civilian shuttles; fewer triangles)
- "[Star Wars: Y- Wing](https://sketchfab.com/3d-models/star-wars-y-wing-b8bb6476b1b14ba48987c7efc7b7087a)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/y-wing.glb`, with metal textures; its body brightened and its materials less metallic)
- "[Star Wars: Gamma-class Assault Shuttle](https://sketchfab.com/3d-models/star-wars-gamma-class-assault-shuttle-1a0571dca4c0436d8faff6fdbb948c17)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/assault-transport/assault-transport.glb`, for the assault transport; fewer triangles, less metallic)
- "[SW Victory Cruiser/Star Destroyer](https://www.thingiverse.com/thing:3912665)" by [MoffKalast](https://www.thingiverse.com/moffkalast), from the [Star Wars: Interregnum](http://www.moddb.com/mods/star-wars-interregnum) mod team's model (GoaFan77, Ahobgoblin, ERock72, Evillejedi, Maxloef, Warb_Null, Jeroenimo, Suk Munky), licensed under [CC BY](https://creativecommons.org/licenses/by/4.0/) (`webGL/models/vsd/vsd.glb`; converted from STL and textured with plating from the ISD model's own maps)

This model is used under CC BY-NC, so the game must stay non-commercial while it's in use:

- "[Ton-Falk Class Escort Carrier](https://www.thingiverse.com/thing:4942714)" by [Lopiv2](https://www.thingiverse.com/lopiv2), licensed under [CC BY-NC](https://creativecommons.org/licenses/by-nc/4.0/) (`webGL/models/escort-carrier/escort-carrier.glb`; converted from STL and textured with plating from the ISD model's own maps)

The Assault Gunboat's file is named after its class, the Alpha-class Xg-1 Star Wing.

The Super Star Destroyer (`webGL/models/executor/executor.glb`, plated with the ISD model's textures), the Emperor's palace (`webGL/models/palace/palace.glb`), the contact mine (`webGL/models/mine/mine.glb`), Container C (`webGL/models/container/container.glb`), the nav buoy (`webGL/models/nav-buoy/nav-buoy.glb`), the System Patrol Craft (`webGL/models/patrol-craft`, after LucasArts' own models of the ship) and the tug (`webGL/models/tug`, on the shape of the original game's) were made for this game in Blender, after the original's.

The Imperial officers, cadets, TIE pilots and stormtrooper (`webGL/models/people`) were made for this game in Blender with [MPFB](https://static.makehumancommunity.org/mpfb.html), on [MakeHuman](https://static.makehumancommunity.org/about/license.html)'s body, skin, eyes and hair, which are CC0; their uniforms, armour and helmets are our own. [docs/people.md](docs/people.md) says how to change them or make more.

## Image credits

The portraits of Harkov, Zaarin, Vader, the Emperor, Mon Mothma, the flight officer and the Secret Order agent, and `thrawn-original.png`, in `webGL/images/impirials` are cropped from the original game's own cutscenes and briefing room (LucasArts, 1995) and enlarged.

## More docs

- [`RULES.md`](RULES.md) — the game's rules: craft stats, power, damage,
  warheads, the computer pilots and their skill, maps and handling, with
  where each number comes from.
- [`server/README.md`](server/README.md) — deployment notes for the
  Node server.
- [`infra/README.md`](infra/README.md) — Terraform-managed AWS deployment
  and CI/CD.
