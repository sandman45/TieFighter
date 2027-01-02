# Making people

The Imperial officer, the cadets and the TIE pilots are built by script, in Blender, so they can be
changed or added to and built again. Nobody was modelled by hand: there is no .blend file to lose.

| What | Where |
|---|---|
| The builder: bodies, uniforms, helmet, skeleton, poses | `tools/imperial-people.py` |
| Runs it, several at once, and sheets the pictures | `tools/build-people.sh` |
| What it makes, and the game loads | `webGL/models/people/*.glb` |
| Skins, hair, eyes, brows (CC0; git-ignored) | `reference/people/makehuman-assets/` |
| Who is in the game, and how they move | `backdropModels.js`: `PEOPLE`, `PERSONS`, `person()`, `craft()` |
| Where they are used | `ceremonyShots.js`, and MODEL VIEWER → PERSONNEL |

## Setting up (once a machine)

1. Blender 5.0, and the MPFB add-on (MakeHuman's), from its own extensions site:
   `blender --online-mode --command extension install --enable mpfb`
2. MakeHuman's "system assets" pack, CC0 (280 MB):
   <https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip>.
   Unzip its `skins`, `hair`, `eyes`, `eyebrows`, `eyelashes` and `teeth` into `reference/people/makehuman-assets/`
   (only some of the skins and hair are there now; a copy of the whole pack is beside it, for the rest).
3. ffmpeg, for the sheets.

## Changing someone, or adding one

1. Edit `PEOPLE` at the top of `tools/imperial-people.py`. An entry starts from another (`dict(PEOPLE['cadet'], ...)`):
   - `macro`: age, build (`muscle`, `weight`), `height` (0.53 to 0.58 are the cadets'), all 0 to 1;
   - `details`: MakeHuman's face targets by name and strength (`head-square`, `chin-width-incr`, `nose-hump-incr`,
     ...: the `.target.gz` files in the add-on's `data/targets`);
   - `skin`, `hair`, `eyes`, `brows`: folders and colours of the pack;
   - `cloth`, `trousers`, `trim`: linear colours; `skirt`, `flare`, `folds`: the tunic's cut;
   - `crowd`: the share of triangles kept, for the lighter people of the ranks (about 14k triangles, 1.4 MB,
     against 4 to 6 MB for a full one).

   The part of the name before the `-` is the kind (`officer`, `cadet`, `pilot`): it picks the uniform.
2. `bash tools/build-people.sh cadet-b` (Git Bash; about 15 s, several at once). It writes
   `reference/people/out/cadet-b.jpg`: front, back, face and salute. Look at it.
3. `bash tools/build-people.sh --install cadet-b` puts it in `webGL/models/people/`.
4. Someone new also needs adding to `backdropModels.js`: `PERSONS` (for cutscenes), `CROWD` if light, and `URLS`,
   `PEOPLE` and the model viewer's `MODEL_GROUPS` to be shown there. Unit tests check the files are there.
5. If `cadet` itself changes shape, the badge moves: the build prints `BREAST` (Blender's axes, x y z); in
   `ceremonyShots.js` `BREAST` and `CLOTH` are the game's (x, z, -y).
6. See it in the game: `cd reference/cutscene-tools && node shots.js ranks,pinning,formation s 1,3,5` (the server
   running), and Ctrl+F5 in the browser, which keeps old models.

## How it is made

MPFB makes the body and its game skeleton. The tunic, trousers, boots and gloves are cut from the body's own
clothing shell, so they bend with it; the cap, the helmet and the chest box are built from numbers. Shading is
baked into the vertex colours. Clips start from attention: `salute` for all, `pin` for the officer, whose `jaw`
bone the game moves (`speak`). All but the pilots have a `lids` bone too, hinged through the eyes, which takes the
upper lids and lashes as far as MakeHuman's own shut eye has them (`blink(share)`; `blinkAt(t, seed)` says when).

**Walking is no clip.** `js/cutscene/peopleMoves.js` plants each foot somewhere along the way, holds it there and bends the
legs to reach, so feet don't slide, and slopes and steps work: `walk(one, wayThrough([[x, z], …]), goneBy(t, length))`, after
`act('salute', 0)` and before `look`. Any `act` after it in the same
frame puts the legs and arms back, and they glide: `node limbs.js` in the kit measures the swing in the real scenes.
**Or they stomp**: a foot has to have stopped falling when it lands, the hips rise and fall a few centimetres in a smooth
curve, turn, dip and go over to the foot that is down, and strides are short. `node gait.js cadet` measures it.
`node walk.js cadet` in the kit draws one and says how far a planted foot moves.

## What was learnt

- **The shoulder goes up with the arm** (`shrug`, before `arm`): with the collarbone left as at attention, an arm held up
  hung from the armpit and the shoulder seemed to drop. Upper arm level, the shoulder a little raised; too much and the
  officer's rank cylinders sink into the cloth. Do the same for any new pose with a hand above the chest.
- A salute is **palm down**, the back of the hand outward, and the hand comes up in front of the chest. Check hands from
  in front, above and below.
- The cadets and officers are white European men, of different heights (the user's choice for the Empire here).
- Hair: `short01`, `short02` and `short04` suit; `short03` hangs over an eye. Under an officer's cap only `short01` and
  `short04`: `short02` comes through it.
- `officer-a` and `officer-b` stand by on the dais at the graduation: nobody else should have Goran's face.
- Nobody in the ranks should have the graduate's face.
- `officer-c` keeps the registry's desk (the pilot screen), and `trooper` guards its door.
- The **trooper** is the pilot's body in armour: `MASKED` kinds have no face, lids or jaw. Plates are shells pushed out from the body
  (`plate`, `panel`): too close to it and the suit shows through. The helmet is one shape (`head_at`), its eyes, frown and
  stripes pieces laid on it (`mark`), as colouring its own faces gave ragged edges. The rifle has a bone of its own in the right
  hand, and his `salute` goes from the guard's stance to the rifle brought up. He isn't made to walk: his arms hold the rifle.
- Cutscenes put the gamma back and the menus don't: `person()` uses the file's colours, `craft()` lightens copies.
- Thinning a mesh tears where two colours meet unless the edge is split there first; and the lenses are pieces of their own.
- A tunic's skirt goes with the part of the leg under it, or the trousers come through as a knee rises.
- Still rough: the lids of the lighter people are dark when shut (seen only close to); the officer's sideburns have a hard edge, his code cylinders are partly sunk.
