#!/usr/bin/env bash
# Builds the hangars and the shuttle's legs and ramp, and shows them in their shots
# (docs/hangars.md):
#   bash tools/build-hangars.sh [--install] [--full] [landing-bay] [tie-bay] [ceremony-hall] [concourse] [registry] [shuttle-gear]
# Without --install the game's own files are left alone: the pictures are of the new ones.
# --full is the quality the game has (a couple of minutes each); else a quick look.
# BLENDER: Blender's program, if it isn't where it usually is. The sheets need the
# game's server on port 3000 and the kit in reference/cutscene-tools.
set -u
cd "$(dirname "$0")/.." || exit 1
BLENDER="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.0/blender.exe}"
OUT=reference/hangars
SIZE=2048 SAMPLES=64 INSTALL= WHAT=()
for a in "$@"; do case $a in
    --install) INSTALL=1;;
    --full) SIZE=4096 SAMPLES=256;;
    landing-bay|tie-bay|ceremony-hall|concourse|registry|shuttle-gear) WHAT+=("$a");;
    *) echo "what is $a?"; exit 1;;
esac; done
[ ${#WHAT[@]} = 0 ] && WHAT=(landing-bay tie-bay ceremony-hall concourse registry shuttle-gear)
mkdir -p "$OUT"
for w in "${WHAT[@]}"; do
    if [ "$w" = shuttle-gear ]; then args=(tools/shuttle-gear.py -- "$OUT/$w.glb"); else args=(tools/imperial-hangars.py -- "$OUT" "$w" $SIZE $SAMPLES); fi
    "$BLENDER" -b --factory-startup --python "${args[@]}" > "$OUT/$w.log" 2>&1 &
done
wait
# (a tool prints its last line only once its file is written)
for w in "${WHAT[@]}"; do
    grep -qE "^(HANGAR|GEAR) " "$OUT/$w.log" || { echo "$w FAILED: see $OUT/$w.log"; exit 1; }
    grep -E "^(HANGAR|LIGHT|GEAR) " "$OUT/$w.log"
done
if [ -d reference/cutscene-tools ]; then
    shots=()
    # (the concourse and the registry are the menus', not a shot's)
    case " ${WHAT[*]} " in *' concourse '*) MODELS="$(pwd -W 2>/dev/null || pwd)/$OUT" node reference/cutscene-tools/room.js CONCOURSE "-3,9,17>-0.5,5.5,-3@58 -14,3.2,-4>-12,1.2,-16@55" && echo "and at reference/cutscene-tools/out/room.jpg";; *' registry '*) MODELS="$(pwd -W 2>/dev/null || pwd)/$OUT" node reference/cutscene-tools/room.js REGISTRY "0,1.25,0>0,1.6,-5@58 1.2,1.6,-3>6,1.7,-11.5@60" && echo "and at reference/cutscene-tools/out/room.jpg";; esac
    for w in "${WHAT[@]}"; do case $w in concourse|registry) ;; tie-bay) shots+=(tieBay);; ceremony-hall) shots+=(assembly ranks pinning formation);; *) shots+=(landingBay);; esac; done
    for s in $(printf '%s\n' ${shots[@]+"${shots[@]}"} | sort -u); do
        MODELS="$(pwd -W 2>/dev/null || pwd)/$OUT" node reference/cutscene-tools/shots.js "$s" s $(case $s in *Bay) echo 0.3,6,11,15.8;; *) echo 0.3,2.5,4.7,7;; esac) | grep -v "UV set" &
    done
    wait
    echo "look at reference/cutscene-tools/out/sh_*.jpg"
fi
[ -n "$INSTALL" ] || { echo "not installed (--install puts them in the game)"; exit 0; }
for w in "${WHAT[@]}"; do
    if [ "$w" = shuttle-gear ]; then to=webGL/models/shuttle; else to=webGL/models/hangars; fi
    cp "$OUT/$w.glb" "$to/" && echo "installed $w"
done
