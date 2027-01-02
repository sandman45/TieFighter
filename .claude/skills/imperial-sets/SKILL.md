---
name: imperial-sets
description: Make or change the places cutscenes are set in (the Star Destroyer landing bay, the TIE bay, the main menu's concourse, the pilot screen's registry, or a new interior such as a bridge or corridor) and moving parts fitted to ships (the shuttle's landing legs and ramp). Use whenever a room, set or ship part is to be built or altered in Blender by script.
---

Read `docs/hangars.md` first: the steps, how the baked light works and what went wrong before. In short:

1. Look at pictures, note what makes the place itself, settle sizes in metres.
2. Edit `tools/imperial-hangars.py` (`landing_bay()`, `tie_bay()`, or a new function beside them) or `tools/shuttle-gear.py`.
3. `bash tools/build-hangars.sh WHICH` and look at `reference/cutscene-tools/out/sh_*.jpg`; repeat until right.
4. `bash tools/build-hangars.sh --full --install WHICH`. A new room also goes in `backdropModels.js#PLACES`, `hangars.js#ROOMS` and the build script.
5. Look at the scenes it is in (`docs/cutscenes.md`) and run the tests.
6. Keep `docs/hangars.md`, `docs/cutscenes.md`, `CLAUDE.md` and `README.md` in step.

Another artist's picture is for style only: make the layout our own. No models whose licence forbids sharing.
