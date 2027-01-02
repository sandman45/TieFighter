#!/usr/bin/env bash
# Builds people with tools/imperial-people.py, side by side, and sheets their pictures
# to look at (docs/people.md). From the repo's root, in Git Bash:
#
#   bash tools/build-people.sh cadet-b cadet-c             build and look
#   bash tools/build-people.sh --install cadet-b cadet-c   and put them in the game
#
# BLENDER: blender's path, if it isn't the one below. ffmpeg makes the sheets.
set -u
cd "$(dirname "$0")/.."
BLENDER="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.0/blender.exe}"
ASSETS="$PWD/reference/people/makehuman-assets"
OUT="$PWD/reference/people/out"
install=; [ "${1:-}" = --install ] && { install=1; shift; }
[ $# -gt 0 ] || { echo "who? officer officer-a officer-b officer-c trooper cadet pilot cadet-a cadet-b cadet-c pilot-a"; exit 2; }
[ -x "$BLENDER" ] || { echo "no Blender at $BLENDER (set BLENDER)"; exit 2; }
[ -d "$ASSETS" ] || { echo "no $ASSETS: see docs/people.md"; exit 2; }
mkdir -p "$OUT"

build() {
    rm -f "$OUT/$1.glb" "$OUT/$1"-*.png
    "$BLENDER" -b --python tools/imperial-people.py -- "$OUT" "$ASSETS" "$1" "$OUT" > "$OUT/$1.log" 2>&1
    # (Blender ends well even when the script fails)
    if ! grep -q "^PERSON $1 " "$OUT/$1.log" || [ ! -s "$OUT/$1.glb" ]; then
        echo "FAILED $1: $OUT/$1.log"; grep -E "Error|line [0-9]+, in" "$OUT/$1.log" | tail -5
        return 1
    fi
    grep -E "^(PERSON|BREAST)" "$OUT/$1.log" | sed "s/^/$1: /"
    ffmpeg -v error -y -i "$OUT/$1-full.png" -i "$OUT/$1-back.png" -i "$OUT/$1-face.png" -i "$OUT/$1-salute.png" \
        -filter_complex hstack=4 "$OUT/$1.jpg" && echo "$1: look at $OUT/$1.jpg"
    [ -z "$install" ] || cp "$OUT/$1.glb" webGL/models/people/
}
jobs=(); for who in "$@"; do build "$who" & jobs+=($!); done
bad=0; for job in "${jobs[@]}"; do wait "$job" || bad=1; done
exit $bad
