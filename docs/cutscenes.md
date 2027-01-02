# Making a cutscene

How the opening and Harkov's offer were remastered from the original, and how to do the next one.
What each file does is in `CLAUDE.md` ("Cutscenes"); this is the order to work in, and what was learnt.

The original's art and voices are LucasArts'. What the tool makes goes to `webGL/cutscenes/`, which
git ignores: **never commit or deploy it.** The game plays on without it.

## The kit

`reference/cutscene-tools/` (ignored by git, so on the author's computer only, about 90 MB):

| What | For |
|---|---|
| `realesrgan/` | the upscaler, the tool's `--esrgan` |
| `fluidsynth/bin/fluidsynth.exe` | plays the music, the tool's `--fluidsynth` |
| `original-to-mp4.py SCENE2 scene2_f out.mp4 [WRK]` | the original as a video with its sound, to watch beside ours |
| `film-sheet.py SCENE2 scene2_f [every n]` | a sheet of a film's frames, its parts, and the frame each sound starts at |
| `wrk-frames.py OS1-V3 [n]` | stills of a pre-rendered stream |
| `compare.py <key> <shot> x0,y0,x1,y1 out.png <frames>` | our painted shot above the original's, the same crop |
| `shots.js <shots> s\|o [times]` | a sheet of our 3D shots (`s`), or which hulls overlap (`o`); needs the game's server on 3000 |
| `shots.js <shots> sw [times]` | the same through the lens, for a `wide` scene (`swg`: the gold version) |
| `angles.js <shot> <looking at> <degrees> "<eye> <eye>" <times>` | camera angles side by side, to find one nothing gets in the way of |
| `play-own.js <key> <folder>` | plays one of our own through in a browser, with stills, its sounds and how it ended |
| `frame-time.js` | how long the ceremony's frames take, through the lens and not |
| `salutes.js OUT.jpg [folder of .glb]` | everyone saluting, to compare before and after |
| `hull-gap.js` | how near ships come to the biggest one's real hull |
| `camera-fit-example.py` | how the fleet shot's camera was worked out from the original's frames |

Pictures go to its `out/`. The Python ones use the reverse-engineering notes' own tools
(`Rea/Sources/tiefighter/tools`: `film.py`, `wrk.py`, `lfd.py`). If the kit is gone: both programs
are free downloads (README), and the formats are in those notes' `tie-formats.md` (§8 `.WRK`, §12 `FILM`).

## The steps

1. **Look at the original first.** Make the mp4 and the sheets, and list its shots, the words, and the
   frame each voice starts at. A film runs at 10 frames a second.
2. **Choose for each shot: upscale or rebuild.**
   - People, rooms, painted backdrops: a `film` shot, the original's art upscaled part by part.
   - Ships in space, and anything pre-rendered (a film with a `CUST` block: its pictures are a `.WRK`
     stream, which the tool does not read): a `space` shot, ours in 3D with the game's models. The film
     still gives the sounds and the length.
3. **Describe it in `SCENES`** in `tools/cutscene-from-original.py`: `music`, then the `shots` in order,
   each with its `film`, `frames` if only some, `lights`, `without`, and `text` as
   `[first frame, last frame, words]`. The words are the original's, timed by hand to the voices.
4. **Build any 3D shots** in `webGL/js/cutscene/spaceShots.js#SHOTS` (helpers in `shotKit.js` and
   `spaceKit.js`), and who fires at whom in `gunfireTimes.js`.
5. **Run the tool**, from the repo's root:

   ```
   python tools/cutscene-from-original.py <key> --esrgan reference/cutscene-tools/realesrgan --fluidsynth reference/cutscene-tools/fluidsynth/bin/fluidsynth.exe
   ```

   Again after any change to `SCENES` or `gunfireTimes.js` (it lays the sounds); not for changes to a
   3D shot's look.
6. **List it** in `webGL/js/cutscene/cutscenes.js#CUTSCENES` under its battle's id. Everything else
   follows: it plays when the battle is finished, it joins the battle's mission list, and
   Settings → DEVELOPER → CUTSCENE lists it.
7. **Check it**: the sheets beside the original's, hulls overlapping, `npm run test:unit`, then watch it
   through from the DEVELOPER panel. Update `README.md` and `CLAUDE.md`.

## What was learnt

**Keep close to the original.** Its camera, paths and timing come first. For the fleet shot that meant
working the camera out from where the ships' corners are in its frames, not staging it by eye. What
differs on purpose is listed in `CLAUDE.md` and the README; don't add to it without asking.

Painted shots:
- Upscale eyes and mouths together with the picture behind them and cut them out again, or a seam shows.
  Look closely at a mouth when a hand or anything else passes near it: that is where Thrawn's glitched.
- Something a few pixels wide upscales to nonsense. The Emperor's eye had to be painted (`EYES`).
- The upscaler takes single bright pixels for noise: name those parts in `lights`.
- A line must run to its end, over the next shot if need be.

3D shots:
- No ship through another, and every gun's bolts from its real muzzle toward where the target will be.
- Engines lit on every ship that has them, with the glow at the nozzles. Look from behind.
- Fighters looked slow at first: `TIE_SPEED` is the pace that was settled on.
- There is nothing for metal to reflect, so a metallic material comes out nearly black. Keep `metallic`
  at 0.2 or less, and check a new model in the model viewer.
- A shot is drawn from its own time only, never from the last frame's.
- A place seen close up deserves its own model (the palace, `cityShot.js`), and lettering is made in 3D
  (the title), not upscaled.
- Check what a place is before building it (Coruscant is a city all over; the Rebel base's world is not).

## One of our own

The prologue's two (`arrival`, `graduation`) use nothing of the original's, so they need no tool and no
ignored folder, and deploy. Their shots are in `academyShots.js`; their order, words, music and sounds in
`ownScenes.js#OWN`; when they play, in `cutscenes.js` (`INTROS` before a battle, `CUTSCENES` after it).
A shot with `honours` is only for a distinguished graduate (the DEVELOPER list's GRADUATION WITH DISTINCTION
plays them for any pilot); what follows it moves up when it is left out.
`shots.js` sheets and checks them too (`?gold` for the distinguished graduate's wings). A light from below
(`over`'s) keeps undersides from being black over a bright planet, and a shot needs something moving in it
to its last second.

People of our own (an officer, cadets and TIE pilots) come from `tools/imperial-people.py` (to change or add one: [people.md](people.md)); the
graduation's ceremony (`ceremonyShots.js`) shows how they are used: `person(who)`, then `act`, `look` and
`speak` from the shot's own time. What it taught:
- this renderer puts the gamma back, so a colour picked by eye needs `convertSRGBToLinear()`, or a dark hall comes out white;
- a mouth has to open wider than seems right, and the camera be close, or nobody sees it move;
- a glowing material of a model (the station's force field) comes out near white too: `academyShots.js#academy` dims copies of it;
- for a crowd, use the light copies, with several faces, and none of them the lead's;
- check hands from in front, above and below: a salute is palm down.

### Shot as a film is: `wide` and the lens

`wide: true` on a scene in `OWN` (the prologue's two) shows it 2.39 to 1 (1920 x 804), through `lens.js`: focus, a glow
round lamps, haze with distance, cool shadows and darker corners. The original's remastered ones stay 4:3.
A shot says how by giving back `lens: { focus, open, haze, glow }` beside its `draw`, which may change it as it goes:
`focus` in metres, `open` how little is sharp (0 all of it, 1 a close-up). One without (the ships in space) has no
blur, and its camera comes in a little, as the picture is less tall. In `ceremonyShots.js`,
`look(from, to, degrees, { on, open, light })` works the focus out from the place `on`, and `light` sets that angle's lamps.
`welcomeShots.js` (the arrival's landing and the ramp) is the other example.
What it taught:
- people stand indoors: the academy's deck is open to space, so the shuttle sets down in `LANDING_BAY`. Nobody can walk yet (the clips are `salute` and `pin`), so the cadets are in line after a cut;
- `shots.js`'s overlap check (`o`) can hide parts of a ship in a sheet made by the same run: sheet it on its own before believing it;
- put the camera low and close with a narrow lens (17 to 25 degrees), something out of focus in front, and move it slowly;
- cut within a shot (`pinning`: the two of them, his hands, the salute), and check every angle at several moments: an arm or a back gets in the way;
- go easy on the blur: the user had it turned down twice, to half (`WIDEST` in `lens.js`), and most on the cadets (`ranks`, `open: 0.4`), as the people behind are meant to be seen;
- a face needs a lamp of its own (`keyFrom`), and a mouth seen that close opens about half as far;
- with the lens on, the renderer's `outputEncoding` has to be linear. Otherwise a mirror deck and the picture want different shaders, and three.js makes every one again each frame (115 ms, where it is now about 30);
- it is drawn at twice the size, and smaller by itself on a computer that can't keep up. `shots.js NAME sw` sheets it (`swg` gold), and `bench` in `_shots.html?big&wide` times it.

## Sets: the hangars

`hangars.js` has rooms to set a scene in, in metres with the deck at 0, and the DEVELOPER list a walk round
the first two (SET · LANDING BAY, SET · TIE BAY):

| | What | Size |
|---|---|---|
| `LANDING_BAY` | a Star Destroyer's main bay, after *Return of the Jedi*'s: mirror deck, wide mouth framed in light (at -Z), leaning ribs; a shuttle stands at `SHUTTLE_STAND` | 104 x 128 x 33 |
| `TIE_BAY` | a closed hall for TIEs, hung at `TIE_RACKS`, over a hatch in the deck; cabins, platforms, walks | 62 x 84 x 21.5 |
| `CEREMONY_HALL` | Skystrike's, in the graduation: the landing bay's look in a smaller room, its far wall (at +Z) with blast doors, a dais at z -1.7; brings no lights of its own | 34 x 42 x 13 |

In a shot: `await hangar(set, 'TIE_BAY')` after `space({ light: 0, shadeLight: 0 })`; it brings the lights for who and
what is in it. `ranks(scene, kinds, places)` stands a crowd in few draws (they can't move: use `person` for
anyone who must). A parked TIE is 7.4 long, a shuttle with its wings up 22.

A shuttle that stands on a deck needs `const gear = await landingGear(shuttle)` (`backdropModels.js`): `gear.legs(share)`
and `gear.ramp(share)` bring its legs and boarding ramp down (0 shut, 1 down), and its origin goes `gear.stands` above the
deck. `tools/shuttle-gear.py` makes them (a few seconds). Look at what is under each foot where the deck isn't flat: the
ramp takes how much higher its end lands (`gear.ramp(share, up)`).

How they are built, changed and added to: [`hangars.md`](hangars.md).

## What is left

From the game's `RESOURCE/SCENEn.LFD`. That scene *n* is Battle *n*'s is from the names and what is
said in them. Battle 7 has no `SCENE7.LFD`. Times are the films' own lengths.

| Battle | Films | Length | How |
|---|---|---|---|
| 1 | `scene1_f` | 44 s | **done** (`harkov`) |
| 2 | `scene2_f` (also `newtour`, `shuttlec`, `landsd`) | 36 s | painted: Harkov speaks peace to the two warring worlds |
| 3 | `scene3_f` | 36 s | painted: Thrawn and the platform's repairs |
| 4 | `scene4a`, `scene4b` | 40 s | painted: Zaarin shows Vader the TIE Advanced |
| 5 | `scene5_f` | 25 s | painted: Vader and Harkov |
| 6 | `scene6_f` | 12 s | painted: Zaarin's beam weapon |
| 8 | `battle8a` to `battle8d` | 71 s | layered: three shots in space, perhaps 3D, then Zaarin aboard his Star Destroyer (painted) |
| 9 | `scene9_f`, `scene9b` | 58 s | layered: the TIE Defenders brought aboard, then Thrawn. Streams `SCENE9`, `SCENE9A`, `SCENE9E` beside it |
| 10 | `scene10a`, `scene10b` | 52 s | painted: the Emperor makes Thrawn a Grand Admiral |
| 10 or 11? | `secd_f` (in `SCENE10`) | 39 s | painted: the Emperor and Thrawn, the Missile Boat |
| 11 | `shot1` to `shot4` | 102 s | a scientist shows the cloaking device, by the voices' names (`11csat`) to Thrawn. `shot2` and `shot3` are streams: 3D |
| 12 | `scene12` | 43 s | painted: Vader tells the Emperor all is ready at Endor. Streams `SCENE12`, `SCENE12A` beside it |
| 13 | `s1_v3`, `s2-v2`, `s3-v10`, `scene13d` | 66 s | Zaarin's end. All but the last are streams: 3D, people included |
| 13 | `sece_f` (in `SCENE10`; its voices are named `13cs...`) | 57 s | painted: the Emperor and Thrawn |

Words, in the notes' `all_text.txt`: Battles 2 to 6 are TIETEXT0 312-348, Battles 8 to 10 are TIETEXT1
8-50, Battles 11 to 13 are TIETEXT2 15-68. Which lines go with which film is from what they say: check
against the voices.
Music: `TIEMUSIC.LFD`. Tracks that sound likely by name only: `harkspy`, `harkkill`, `thrawny`,
`bweapon`, `evilmonk`, `medical`, `funeral`.

A **Film Room** (the original had one) was put off until there are more cutscenes to show.
