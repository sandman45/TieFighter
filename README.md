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
them with the arrows. Hit **CONTINUE ►** to reach the main menu.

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
  recharges, below drains, and each step costs or gives speed)
- **G** — dock (when near a friendly ship that accepts docking)
- **F8** — the flight tuning panel, once Settings → FLIGHT TUNING is on
- **Esc** — pause menu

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

## Model credits

These models are used under CC BY 4.0:

- "[Star Wars: Alpha-class Xg-1 Star Wing](https://sketchfab.com/3d-models/star-wars-alpha-class-xg-1-star-wing-b07306d348a44991ae7d0bbcff95fe90)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/gun-boat/star_wars_alpha-class_xg-1_star_wing.glb`)
- "[Star Wars: CR-90](https://sketchfab.com/3d-models/star-wars-cr-90-60e26a508ca84126b30f01461f60086e)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/corvette/star_wars_cr-90.glb`)
- "[Star Wars: XQ6 Platform](https://sketchfab.com/3d-models/star-wars-xq6-platform-54fa4ea052e64dcf9caba6e91db9612e)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/platform-space-station/star_wars_xq6_platform.glb`)
- "[Star Wars: GR-75 Medium Transport](https://sketchfab.com/3d-models/star-wars-gr-75-medium-transport-071b158d02c044ee9b431aeb28b85b6a)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/transport/star_wars_gr-75_medium_transport.glb`)
- "[Star Wars: Nebulon B Frigate](https://sketchfab.com/3d-models/star-wars-nebulon-b-frigate-1986f7b0dee647b3b2374eb80dbd1faf)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/frigate/star_wars_nebulon_b_frigate.glb`)
- "[Star Wars: BFF-1 Bulk Freighter](https://sketchfab.com/3d-models/star-wars-bff-1-bulk-freighter-2131f750afff479588a46321d17ee25f)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/freighter/star_wars_bff-1_bulk_freighter.glb`)
- "[Star Wars: YT-2400 Light Freighter](https://sketchfab.com/3d-models/star-wars-yt-2400-light-freighter-ccd2749df33641fba7a5326500abdbfb)" by [Daniel](https://sketchfab.com/DanielAndersson), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/lite-freighter/star_wars_yt-2400_light_freighter.glb`)
- "[Arquitens-Class Light Cruiser](https://sketchfab.com/3d-models/arquitens-class-light-cruiser-802fa70fb8cd46f5b741cb6b99f66229)" by [A308 Digital](https://sketchfab.com/A308), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (`webGL/models/light-cruiser/arquitens-class_light_cruiser.glb`; packed into one file with smaller textures)

The Assault Gunboat's file is named after its class, the Alpha-class Xg-1 Star Wing.

## More docs

- [`RULES.md`](RULES.md) — the game's rules: craft stats, power, damage,
  warheads, the computer pilots and their skill, maps and handling, with
  where each number comes from.
- [`server/README.md`](server/README.md) — deployment notes for the
  Node server.
- [`infra/README.md`](infra/README.md) — Terraform-managed AWS deployment
  and CI/CD.
