#!/usr/bin/env bash
# Full pipeline, one Blender process at a time (memory). Idempotent: every stage reloads the previous stage's
# .blend from build/ and overwrites its own outputs.
#   bash art/cat3d/build_all.sh              # everything
#   bash art/cat3d/build_all.sh 4 5 6        # only the listed stages
#   LOOK=toon bash art/cat3d/build_all.sh    # look override (default: config.json, "pbr")
set -euo pipefail
cd "$(dirname "$0")/../.."          # repo root
S=art/cat3d/scripts
BLENDER=${BLENDER:-blender}
LOOK_ARG=()
[ -n "${LOOK:-}" ] && LOOK_ARG=(--look "$LOOK")

run() { echo "=== $1"; "$BLENDER" -b --factory-startup --python "$S/$1" -- "${@:2}"; }

stages=("$@"); [ ${#stages[@]} -eq 0 ] && stages=(1 2 3 4 5 6 7 8 9 10 11)
for st in "${stages[@]}"; do
  case "$st" in
    1) run 01_import_normalize.py ;;
    2) run 02_tail.py ;;
    3) run 03_materials.py --compare "${LOOK_ARG[@]}" ;;   # also renders build/material_compare.png
    4) run 04_rig.py ;;
    5) run 05_expressions.py ;;
    6) run 06_poses.py "${LOOK_ARG[@]}" ;;                 # build/posters/*.png + contact_light/dark.png
    7) run 07_neutral_loop.py ;;                           # build/anim/neutral.webp + neutral_strip.png
    8) run 08_rig_test.py ;;                               # build/rigtest/contact_rig.png
    9) run 09_state_loops.py --states all "${LOOK_ARG[@]}" ;;             # sheets/*.webp, posters/*.webp, manifest.json, anim/all_strips*.png
    10) run 10_accessories.py ;;                           # build/accessories/ ONLY: layer sheets, posters, manifest, store icons, contact*.png (needs stage 5, contact pages need stage 9 frames)
    11) run 11_icons.py ;;                                 # build/icons/ ONLY: app icon set + contact.png
    *) echo "unknown stage $st"; exit 1 ;;
  esac
done
echo "done"
