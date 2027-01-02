# The hangars and the shuttle's legs: how they were built

Three Imperial hangars and the Lambda shuttle's landing gear, ours from nothing, each made by a script in headless Blender.
This is how, so they can be changed and more can be made. Putting a scene *in* one is in [`cutscenes.md`](cutscenes.md)
(Sets); people to stand in it, [`people.md`](people.md).

| | Made by | In the game |
|---|---|---|
| `landing-bay`, `tie-bay`, `ceremony-hall` | `tools/imperial-hangars.py` | `webGL/js/cutscene/hangars.js` (`hangar(set, which)`) |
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
| `node deck-level.js` | level places to stand on the academy's deck, by how far from where the shuttle is now |

Then `npm test` and the browser tests, and play the two sets from Settings → DEVELOPER → CUTSCENE.
