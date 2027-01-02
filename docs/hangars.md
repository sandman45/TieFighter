# The hangars, the concourse, the registry and the shuttle's legs: how they were built

Three Imperial hangars, the main menu's concourse, the pilot screen's registry and the Lambda shuttle's landing gear, ours from nothing, each made by a script in headless Blender.
This is how, so they can be changed and more can be made. Putting a scene *in* one is in [`cutscenes.md`](cutscenes.md)
(Sets); people to stand in it, [`people.md`](people.md).

| | Made by | In the game |
|---|---|---|
| `landing-bay`, `tie-bay`, `ceremony-hall` | `tools/imperial-hangars.py` | `webGL/js/cutscene/hangars.js` (`hangar(set, which)`) |
| `concourse`, the main menu's | `tools/imperial-hangars.py` | `webGL/js/scenes/menu/concourse.js` |
| `registry`, the pilot screen's | `tools/imperial-hangars.py` | `webGL/js/scenes/menu/registry.js` |
| `shuttle-gear`: legs, their doors, the ramp | `tools/shuttle-gear.py` | `backdropModels.js#landingGear(ship)` |

```
bash tools/build-hangars.sh tie-bay                     # a quick look (about half a minute); the game's files left alone
bash tools/build-hangars.sh --full --install tie-bay    # as the game has it (two to three minutes), and into the game
```

It needs Blender 5.0 (`BLENDER` says where) and, for the pictures, the game's server on port 3000 and the kit in the
git-ignored `reference/cutscene-tools/`. What it builds goes in `reference/hangars/` first.

## The steps

1. **Look at pictures first, and write down what makes the place itself.** For the film's bay: a black mirror of a deck, a
   wide mouth with a thick lit frame, leaning ribs with capsule lamps, red lines, one lit disc. Get those right and the rest
   is filling. A film still is a guide to shape; another artist's picture (the TIE bay's) is for its style only: the layout
   is ours.
2. **Settle the sizes in metres** from something known. No official sizes were found, so they are by eye: a person is 1.8,
   a parked TIE 7.4, the shuttle 22 high with its wings up.
3. **Build it from a few shapes**: `prism` (an outline pushed along) does ribs, beams and frames; then `box`, `bar`, `hose`,
   `lattice` (girders), `rail`, `stairs`, `crate`, `console`, `lamp_on`. `landing_bay()` and `tie_bay()` are mostly calls to
   these, so another room is another such function. `ceremony_hall()` is the landing bay's walls, mouth and deck in
   a room a quarter the size, made to fit a scene already shot: same measures, so no camera or person had to move.
4. **Put every face in one of four parts**, by how it is lit:

   | Part | What | Its light |
   |---|---|---|
   | room | walls, ribs, machinery | the light map |
   | deck | the floor | the light map, and the mirror laid on it in the game |
   | thin | rails, girders, hoses: too small for a map | baked into their vertex colours |
   | glow | the lamps | they are the light |

5. **Let the lamps light it.** But for a trace of light from all round, they are the only lights: Cycles bakes what they
   throw, bounces and all, and that is most of why the rooms look real. Brightness is `GLOW`, colours `PAINT`. The tool
   prints `LIGHT middle`: they have 0.26 (landing bay) and 0.15 (TIE bay); the ceremony's is turned down in the game (`ROOMS`' `dim`).
6. **Quick bakes until it is right**, looking at the pictures each time, then one `--full`.
7. **Walk a camera round it** (`landingBay`, `tieBay` in `hangars.js`), with people and craft in it for scale; then the tests.

## How the light gets into the game

A .glb has no place for a light map, so it travels as the *emissive* texture on the second UVs (three.js warns of that,
harmlessly). `hangars.js` makes each material a `MeshBasicMaterial` with it as the `lightMap`, times 3 (`MOST` in the
tool, and here: they must agree). The room is then free of the scene's own lights, which are only for who and what is in it;
`hangar` adds those (`ROOMS`). The deck's shine is a `Reflector` laid on it, blurred and added (`SHINE`).

A baked floor can't take the shadows of who stands on it: the ceremony lays a `ShadowMaterial` plane on the deck and on the
dais, drawn before the shine (`ceremonyShots.js#room`).

## The concourse

The main menu stands in it: after the original's (a round well, a great column, walkways with lit edges and striped rails,
toothed doors, a blue floor), not a copy. Ours: the Empire's cog in the floor, the turning slats of the roof, a gallery
glazed all the way round (`VIEW`, `RISE`) with a world, a Star Destroyer on station, warships on patrol and small craft
going by outside (`concourse.js#FLIGHTS`; high enough to clear the gallery's rail), people who come and go, and each door being an item of the menu.

- It is **round**, so `concourse()` has its own helpers: `at(a, r, z)` (degrees from straight ahead, distance from the
  middle), `swept` (an outline taken round), `walkway`, `bridge`, `striped` (a rail), `facing` (one flat piece).
- **Its doors move**: each leaf is a part of its own (`LEAVES`, nodes `door_0_l` and so on), baked with the room, shut. Lit
  passages are behind them. The leaf slides into the wall, which hides it.
- **Pools of light** (`POOLS`) help its lamps, as the original's look is light falling on the roof and the doors: they are
  only there for the bake.
- `concourse.js` has the same doors and walkways as the tool (a unit test compares them): **change both**. It opens a door
  for the pointer or for whoever comes to it, moves the view toward the door gone through, and puts the menu's items over
  the doors (`doorBox`); a window too narrow for that (`doorsFit`) has the old list.
- Until it has loaded, or if it can't, the menu has the TIEs flying past in space that it had before.

## The registry

Where pilots register, behind the pilot screen: after the original's (a tall dark desk with two screens and its keeper
looking over it, a great round light, blue walls, a door with two stormtroopers), not a copy.

- **The pilot screen lies on the desk**: the list and the name on its left screen, the database on its right, the buttons on
  the shelves under them, CONTINUE before the door (`registry.js#layDesk` measures, `pilot.css`'s `#pilot-screen.desk` lays).
  The page's elements are the same ones as without a room, so a window too small for it (`deskFits`), or no model, has the
  old layout.
- **The view is level** and the picture moved up instead (`deskView`, `setViewOffset`): looking up would lean the screens, and
  the page's rectangles wouldn't fit them. It doesn't sway, for the same reason.
- `DESKTOP` has the same numbers as the tool's `X`, `FOOT`, `HEAD` (a unit test compares them): **change both**.
- CONTINUE, or the door itself, opens it; the guards bring their rifles up, the view goes round the desk and through
  (`PATH`, `LEAVING`), and through the dark into the concourse. A key or a click cuts it short.
- The keeper **leans** over the desk: nodding down as far as that takes puts the collar through the chin.
- `blast_door` in the tool is any room's: a frame, the passage behind, two leaves of their own.

`MainMenu.js` shows one room or the other, or space, by which screen is up (`change`). It fetches first the one that is
wanted, and gives each to the graphics card a part at a time (`ready`): all at once stopped the page for over two seconds.
**Both rooms have the same number of lights of each kind**: with different ones three.js would make every shader again.

## The shuttle's gear

- It is built in the **shuttle model's own units** (1 / 9.3 to a metre), measured from it: where its belly is, how high the
  neck, what is flat enough to take a leg. So it goes into the model as it is, at any size.
- Every moving part is **its own node with its origin on its hinge**; the code only turns, slides or stretches it. Names
  matter: `leg_*`, `door_*_a` / `_b`, `ramp`, and materials `metal`, `dark`, `glow`, which `landingGear` swaps for the
  shuttle's own metal and a plain glow.
- A leg is longer than the hull is deep, so it comes out drawn in (`SHORT`) and lengthens, once its doors have begun to open.
- **Look at what each foot stands on.** The academy's deck has raised plates, and the front foot hung half over one:
  `deck-level.js` in the kit finds a place where all three are level, and `ramp(share, up)` stops on higher ground.

## What went wrong, so it needn't again

- **Faces missing, black gaps**: mirrored shapes came out inside out, and the game doesn't draw backs. `prism` now works out
  which way is out by volume; anything made by hand has to be checked from both sides.
- **Dark and gritty**: paint too dark, lamps too weak, too much grime. Paler paint and stronger lamps, not more light in the
  scene. Few samples look like dirt: judge that only on a full bake.
- **Gaps behind panels** show as black lines: a plain slab behind the wall closes them.
- **The camera went through a hanging TIE**: fly it between the racks.
- **The shuttle looked flat grey**: one strong light from the side and little light from everywhere.
- **Crowds**: people with skeletons are dear. `ranks` freezes each kind at attention and draws them all at once.

## Checking

In the kit's folder:

| | |
|---|---|
| `node shots.js tieBay s 0,5,10` | pictures at those seconds (`MODELS=folder` uses models not yet in the game) |
| `node shots.js landing o` | which hulls overlap |
| `node gear-close.js` | the legs and ramp from close by |
| `node gear-moving.js` | them shut, part way and down, and the deck's height under each foot |
| `node room.js CONCOURSE "x,y,z>x,y,z@degrees"` | any room from anywhere |
| `node menu.js 1920x1080 settings 8` | the real main menu, pointing at an item; how fast it runs |
| `node menu-back.js` | it again after another scene, and in other windows |
| `node registry-voice.js` | when the registry's keeper speaks, and their mouth as they do |
| `node registry.js 1280x720` | the real pilot screen at the desk, and CONTINUE through the door; `registry-more.js`, other windows and states; `registry-hitch.js`, where the page stops |
| `node concourse-people.js "x,y,z>x,y,z@degrees" 4,16` | the concourse at those seconds, and how near its people come to each other |
| `node deck-level.js` | level places to stand on the academy's deck, by how far from where the shuttle is now |

Then `npm test` and the browser tests, and play the two sets from Settings → DEVELOPER → CUTSCENE.
