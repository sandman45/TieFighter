---
name: imperial-people
description: Make or change the game's people (Imperial officers, cadets, TIE pilots, stormtroopers, or a new character in uniform) - faces, hair, height, uniforms, poses - and put them in the model viewer or a cutscene. Use whenever a human character is to be added or altered.
---

Read `docs/people.md` first: setup, steps and what was learnt. In short:

1. Edit `PEOPLE` in `tools/imperial-people.py` (add poses to `CLIPS`).
2. `bash tools/build-people.sh WHO...`, then look at each `reference/people/out/WHO.jpg`.
3. `bash tools/build-people.sh --install WHO...`; someone new also goes in `webGL/js/campaignMenu/backdropModels.js`.
4. Shoot the scenes they are in (`docs/cutscenes.md`), look at them, and run the tests.
5. Keep `docs/people.md`, `CLAUDE.md` and `README.md` in step.

Use only CC0 parts, or ones whose licence allows sharing; never `webGL/models/tie-pilot.glb` (no licence).
