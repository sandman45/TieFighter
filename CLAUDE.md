# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

A Star Wars TIE Fighter browser game: a Three.js (WebGL) client with single-player campaign missions and a Socket.IO-based multiplayer mode, backed by a small Node/Express real-time server. There are two independent npm packages in this repo (`server/` and `webGL/`), tied together only by the root `package.json` orchestration scripts — they do not share `node_modules` or build tooling.

## Commands

Install dependencies for both sub-projects from the repo root:
```
npm run build
```
(equivalent to `cd server && npm i && cd ../webGL && npm i`; `install.bat` does the same on Windows.)

Before first run, create `server/src/.env` (gitignored, not committed) containing:
```
WEB_SERVER=3000
```

Run the server (must be launched from `server/src` — see Gotchas below):
```
cd server/src
node main
```
The Express server serves the compiled-free `webGL/` directory as static content and listens on `WEB_SERVER` from `.env`; open `http://localhost:<WEB_SERVER>/` in a browser to play.

Tests (run `npm install` at the root once first):
```
npm test              # unit, then server
npm run test:unit     # the client's code, in Node, no browser
npm run test:server   # server/test/integration.test.js: spawns the real server on a scratch port
npm run test:e2e      # Playwright, menus only
```
- Unit tests are `unit/*.test.mjs`, on Node's built-in runner. They import the real modules from `webGL/`: `unit/support/loader.mjs` maps the three.js CDN URL to the npm copy (root devDependency `three`, which must stay the same release as the URL; a test checks), `page.mjs` is a small stand-in for the page (`element(id)` reads what the game wrote), and `world.mjs` builds box ships and hand-driven clocks. New game logic gets a unit test here. To run one file: `cd unit && node --import ./support/setup.mjs --test ai.test.mjs`.
- Each test file is its own process, but within a file `EventBus` subscriptions pile up (no unsubscribe), so earlier tests' objects still react to events.
- Browser tests (`e2e/`) cover the menus only and must not launch a mission. They import `test`/`expect` from `e2e/game.js`, which swaps models, sounds and images for tiny stand-ins and draws nothing.
- Nothing automated covers `main.js`'s in-mission flow (pause menu, the wait before the debrief), the scene builders, or how anything looks: play a mission after changing those.

There is no linter configured anywhere in the repo.

## Architecture

### Server (`server/src/`)

- `main.js` — entrypoint. Loads `.env`, then starts `WebpageServer`. A raw TCP-socket transport (`TCPServer.js`) exists but is entirely commented out in `main.js` — it's legacy/dead code kept for reference; Socket.IO is the real transport.
- `WebpageServer.js` — Express + `http` + `socket.io` server. Serves `webGL/index.html` and static assets, and owns all realtime multiplayer state in an in-memory `gameState` object keyed by room name (no persistence — state is lost on restart). Handles room join/leave, ship-selection sync, game start, and per-tick position/state broadcast (`GAME_STATE`) to other players in the same room, plus disconnect cleanup.
- `events.js` — string-constant map of the socket event names the server understands. This is a separate, smaller file from the client's `webGL/js/eventBus/events.js` (which also has local-only UI events) — they are not shared/imported between server and client, just kept manually in sync by convention.

### Client (`webGL/`)

No bundler or build step: the browser loads plain ES modules directly (`<script type="module" src="./js/main.js">` in `index.html`). Three.js and `GLTFLoader` are imported by an absolute CDN URL (`https://threejsfundamentals.org/threejs/resources/threejs/r119/...`) at the top of nearly every file that touches THREE, rather than from `node_modules` — bumping the three.js version means updating this URL consistently across all of those files.

- `js/main.js` — bootstraps the app: wires DOM menu navigation (main menu → ship-select/campaign submenu → mission briefing → gameplay), keyboard/resize listeners, and drives the render loop via `requestAnimationFrame`, calling `sceneManager.update()` and `TWEEN.update()` each frame.
- `js/SceneManager.js` — factory keyed by a "screen" string (`menu`, `shipselect`, `multiplayer`, or a campaign mission key such as `missionOne`). Tears down the previous scene and builds the next one by loading assets through `Manager` and delegating to the matching scene builder. Owns the shared per-frame update loop: syncs the skybox to the camera, updates the targeting reticle, drives weapon collision checks, and renders both the main view and the HUD "target computer" mini-view.
- `js/scenes/{menu,campaign,multiplayer}/` — each scene module is a factory that builds a `THREE.Scene`, camera(s)/renderer(s), loads ships via `ModelLoader`, wires up `CollisionManager`/`WeaponsCollisionManager`, and returns `{ scene, camera, renderer, sceneSubjects, controls, weaponsCollision }` for `SceneManager` to consume.
- `js/scenes/menu/MainMenu.js` is the 3D scene behind the menus: TIEs flying past (`js/sceneSubjects/MenuFlybys.js`, ships from `sceneConfig.js`'s `menu`). It is built once and keeps running across the main menu, pilot, settings and campaign screens (`SceneManager` returns its `screen`, which `main.js` checks before rebuilding). `startMenuMusic` switches from the pilot screen's music once a pilot is chosen.
- `js/utils/Manager.js` + `js/utils/ModelLoader.js` — asset preloading. `Manager` drives the `#loading` progress bar and hands loaded models to the scene's callback. `ModelLoader` maps ship names (`TIE_FIGHTER`, `X_WING`, `ISD`, `SHUTTLE`, etc.) to `.glb` files under `webGL/models/`, and for NPC ships attaches a per-ship `FiniteStateMachine` (fighters: `form` → `attack` → `evade` → `returnToAttack`; the shuttle: `depart` → `return` → `slowDown` → `rise` → `docked` → `lower` → `turnToDepart`) that drives `controls/NpcControls.js`.
- `js/campaignMenu/campaign.js` and `webGL/sceneConfig.js` hold per-mission ship rosters/weapons and global scene defaults (floor, skybox, audio, control scheme) respectively; both are normalized through `js/utils/SceneConfigUtils.js#parseConfiguration`. Per-craft hull, shields, top speed, agility (`rollSpeed`) and model `scale` (fighters and the shuttle, sized to the original's models relative to the TIE/ln at 0.25; the ISD and transports keep their mission scales) come from `js/data/shipStats.js` (ratios from the original game's craft table, scaled so the TIE/ln keeps 100 / 0 / 0.6 / 0.009); both config files fill in only the values an entry leaves out, so an explicit value in a roster overrides the table. The same file gives laser damage per bolt by the shooter's craft type (`laserDamage`: Imperial 20, rebel 25) and the original's size-class reduction for big targets (`hitDamage`: the ISD takes 1/16), which `WeaponsCollisionManager` applies. Shield recharge also follows the original (`shieldRecharge`): 4.24/s for every shielded fighter, shuttle and transport, none for capital ships, and shields may charge to twice their base (`group.shieldCap`; `maxShields` stays the base so the HUD reads 100% at base).
- Missions and multiplayer run on a fixed clock: `SceneManager` takes 60 × `handling.pace` steps a second whatever the monitor (`js/utils/fixedStep.js`) and draws ships and camera smoothed between the last two steps, then puts them back. Everything that moves per call of `update` (ships, bolts, warheads, collisions, the aim crosshair's lead) is therefore per step, not per frame. `js/data/handling.js` holds the pace and the player's handling (gradual speed, eased steering, banking/leaning; `FlyControls#speed` is the speed actually flown, `throttle` the speed asked for, and docking and ramming go by `speed`); its default is `PRESETS.MIX`. Hyperspace speeds are per second: convert with `perSecond`. Settings → FLIGHT TUNING turns on the F8 slider panel (`js/HUD/flightTuner.js`), whose numbers are kept in localStorage and apply only while it is on. Tests that are not about handling pin `PRESETS.ARCADE` (instant speed and turns).
- `js/SocketIO.js` bridges the local `EventBus` (`js/eventBus/EventBus.js`, a minimal pub/sub) to Socket.IO events shared with the server: room join/leave, ship selection, `GAME_STATE` position sync, opponent-disconnect handling.
- Player input is either `controls/PlayerControls.js` (basic) or `controls/FlyControls.js` (full flight model), selected via `sceneConfig.js`'s `controls.flightControls` flag; in `FlyControls`, laser and shield power follow the original game's settings (`controls/PowerSystem.js`: F9 / F10 step each 0–4 from a default of 2 that holds the charge; 3–4 recharge, 0–1 drain, and every step above or below 2 costs or gives an eighth of top speed; the player's shield recharge is driven from there, so `ModelLoader` skips ships with `powerManaged` set); `controls/NpcControls.js` provides the movement primitives for FSM-driven AI ships. Fighters (`FighterFSM`, `InterceptorFSM`) fly the player's flight model: `controls/flight.js` (speed toward a throttle, eased steering, turning about the ship's own axes, shared with `FlyControls`) driven by `controls/pilot.js`, a computer pilot that rolls the target overhead and pulls, fine-tunes near it and comes back level, at `handling.enemySkill` of the turn rates and the craft's agility; its state is `ship.userData.flight`, `steerClear` turns it away after a bump, and attack runs with warheads go at 75% throttle as in the original. The shuttle (`ShuttleFSM`) flies the same way between docks, slowing as the original does on its approach (full, half within 150 of the approach point, a quarter within 60, then stopped), and hovers on and off a dock, turning by quaternion; in flight it bumps off other ships (`shipContact` with an ignore list) but not the ISD it lives in. `ai/shipContact.js` gives the fighters the player (`findPlayer`: the ship with `playerName`; every ship has a userId) and what they are touching (`shipContact`: boxes for small ships, the hull by ray for ships three times their size, such as the ISD, whose box is mostly empty). X-wings (`InterceptorFSM`) chase where their target is going (led by its motion) and fix a point past it only within 120, so a moving shuttle is caught and a stopped one is passed, not circled; they slow to 75% only within firing range. A fighter touching something keeps flying, turned away. X-wings hold fire while another ship is in the line of fire, and escape once the shuttle is destroyed. Y-wings break off 150 from the hull, skim away from it and fly out on the same side before turning back in. Y-wings jump to hyperspace where they are once the ISD is destroyed. Losing the ISD after the mission has already failed (the shuttle, say) still posts `MISSION_FAILED` for it, so `MissionFailureManager` ends the mission; the debrief keeps the first reason. Transports and capital ships keep their own scripted movement.
- Collision handling is split in three: `controls/CollisionManager.js` for ship-vs-static-geometry (e.g. the floor), and `controls/WeaponsCollisionManager.js` for laser hit detection — both post to `EventBus` for HUD/explosion code to react to. `SHIP_DESTROYED` carries `killedBy` (the shooter's or rammer's userId) when a shot or a ram did it; `MissionObjectives` uses it to tell the player they destroyed a craft on their own side, as the original does. Ray tests against ship models for lasers and the aim crosshair go through `js/utils/meshRaycast.js` (`firstHit`), which gives the same answers as `THREE.Raycaster` but sorts each model's triangles into a tree first (built by `ModelLoader` at load); use it for any per-frame ray test, because the plain raycaster is too slow on these models.
- `controls/ShipCollisionManager.js` (the third; campaign only) is the player's ship running into other ships, tested hull against hull with `firstHit`. Fighters, shuttle and transports bounce (`FlyControls#knock`) and take `ramDamage` (shipStats: the original's four times the other ship's size) scaled by how hard they hit; a capital ship (size class divisor above 1) destroys the player unless the throttle is at docking speed, when it is a bump. Damage goes through `WeaponsCollisionManager#applyHit`; a player killed this way has `crashed` on `SHIP_DESTROYED`, so `ShipBreakup` skips the spin.
- Fire effects (both use `js/utils/glow.js` and are drawn on a layer only the main camera shows): `js/sceneSubjects/HitEffects.js` is the flash and sparks where a bolt or warhead lands, called by `WeaponsCollisionManager` (found by its name `EXPLOSION`; damage is only applied when it is among the scene subjects); `js/sceneSubjects/ShipBreakup.js` breaks a destroyed ship into chunks of its own model (`js/utils/shatterModel.js`) on `SHIP_DESTROYED`, and at random spins the player's ship first. `main.js` holds the debrief back until that has played.
- `js/sceneSubjects/Hyperspace.js` moves ships jumping in (`arrive`) or out (`depart`) along their nose, with streaks and a flash; the fighter/interceptor FSMs wait in a `jumping` state meanwhile, and `controls/TransportArrivalManager.js` uses it for the convoy. `ship.jumping` ships can't be hit and `ship.arrived` is false until they are out. Ships with `arrived` false (waiting to arrive, jumped out, or the shuttle put away in the ISD) can't be hit, targeted or rammed either. If the transport the shuttle boards is destroyed, the shuttle flies home (`ShuttleFSM`) and the rest of the convoy flees (`TransportArrivalManager`).
- `js/sceneSubjects/FlybySounds.js` plays a rebel flyby recording (`Audio.js#playFlyby`) when a moving rebel fighter or the shuttle passes within 70 units of the player; campaign only.
- Warheads (concussion missiles, proton torpedoes): `js/data/warheadStats.js` (original damage/speed/lifetime, per-craft launchers, lock time 4.72 s, homing turn/slow tables by lock quality), `js/sceneSubjects/weapons/Warheads.js` (flight, homing, swept hit test: a box proximity fuse on the target, the real hull for capital ships and bystanders; method is `launch`, not `fire`, because MultiPlayer replays remote lasers by calling `fire` on every scene subject), `WarheadLock.js` (lock-on for player and AI; `tooCloseToLaunch`: nobody launches within `minLaunchRange`, 100 of a fighter or shuttle and 150 of a transport or capital ship, measured to the target's box), `js/ai/warheadAttack.js` (AI lock-and-launch). Warheads glow in their colour (missiles orange, torpedoes a larger blue) with a fading exhaust trail, both on the effects layer. Right mouse launches; a ship config's `warhead` picks the type; the TIE/ln and Interceptor carry none, as in the original. Multiplayer sends `GAME_STATE` type `WARHEAD` with `targetId`/`quality`/`warheadType`.
- `js/HUD/hud.js` + `js/HUD/targetingReticle.js` + `js/HUD/aimReticle.js` (laser aim crosshair on the bolts' real path, neon green when a bolt fired now would hit an enemy — leading moving targets by their per-frame motion — amber for a friendly/neutral in the line of fire; drawn on the same `#reticle-overlay` canvas after the target brackets) (in-flight shields/hull/target overlay) and `js/missionBriefing/missionBriefing.js` (pre-mission briefing screen) are DOM overlays driven by campaign config and `EventBus` events — they are not part of the THREE.js scene graph.

### Infrastructure (`infra/`, `.github/workflows/`)

Production is one EC2 instance (tie-fighter.mattsanders.org) managed by Terraform; `infra/README.md` has the details.

- `infra/bootstrap/` is a separate Terraform root with **local** state (state backend + the GitHub OIDC roles); `infra/` is the main root (S3 backend): instance, EIP, Route53, and CloudWatch RUM analytics (`analytics.tf`). All applies are run by hand; CI (`terraform.yml`) only plans.
- `deploy.yml` deploys every push to `master` over SSM (`git reset --hard`, `npm run build`, `pm2 reload`); `visits-badge.yml` writes the README visits count to `webGL/badges/visits.json` (git-ignored) on the instance daily. There's no SSH.
- `webGL/index.html` carries the RUM snippet, gated to the live hostname so local runs and Playwright aren't counted.

## Gotchas

- `aws_instance.tiefighter` has `lifecycle { ignore_changes = [ami, user_data], prevent_destroy = true }`: a replacement would lose the hand-issued TLS cert and change the instance ID. Edits to `infra/user_data.sh.tpl` don't reach the running box; apply them over SSM as well. Making rebuilds safe is issue #78.

- `WebpageServer.js` resolves its static-file path relative to `__dirname` (`../../../webGL`), so the server must be started from inside `server/src` (`node main`) — running it from another working directory breaks static asset serving.
- Multiplayer game state is entirely in-memory on the server; restarting the server drops all active rooms/players.
