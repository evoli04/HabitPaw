# HabitPaw 3D cat (step 4 prototype)

Headless Blender pipeline: Rodin GLB -> cleaned, rigged, textured cat -> state posters and the 32-frame sprite sheets (2 pages of 4x4 cells each) of all 7 states, the 4 shop accessories (transparent layers, store icons) and the app icon set.

- Blender 5.3.1 (Python 3.14, Pillow and numpy are available inside Blender's Python). Headless only, one Blender
  process at a time. No network, no paid API.
- Inputs (read-only): `source/cat_rodin25fast.glb`, `source/cat_source_white.png`; the 2D reference
  `source/cat_source_white.png` (made from the old 2D `cat.png`, now removed from the app) is only read for the comparison image.
- Everything generated goes to `build/` (git-ignored). Stages are saved as `build/stageNN_*.blend`; every script loads the
  previous stage and overwrites its own outputs, so any stage can be re-run alone.

## Run

    bash art/cat3d/build_all.sh              # all stages (a few minutes; stage 5 alone takes about a minute)
    bash art/cat3d/build_all.sh 4 5 6        # only some stages
    LOOK=toon bash art/cat3d/build_all.sh    # use the toon look instead of the configured one
    FRAMES=16 bash art/cat3d/build_all.sh 9 10   # other frame count for stages 9 and 10 (default 32; fps scales to keep the loop duration)

Single stage: `blender -b --factory-startup --python art/cat3d/scripts/<script> -- <args>` (from the repo root).

| # | Script | Output |
| - | ------ | ------ |
| 1 | `01_import_normalize.py` | merge by distance, normalise (height 1, feet at z=0), remove the old tail (hole filled), `FaceFront` UV; `build/tex/*` |
| 2 | `02_tail.py` | new tail tube (thick, round tip, curls forward) |
| 3 | `03_materials.py [--look pbr\|toon] [--compare]` | palette clean-up, both looks, fixed camera and lights, `build/material_compare.png` |
| 4 | `04_rig.py` | 15-bone armature, procedural weights, arm meshes, `legs_hidden` shape key, `build/rigtest/weights_report.json` |
| 5 | `05_expressions.py` | decal expressions (eyes, mouth) on the `FaceFront` UV, `build/expressions/decal_preview.png` |
| 6 | `06_poses.py` | `build/posters/<state>.png` (512, transparent), `contact_light.png`, `contact_dark.png` |
| 7 | `07_neutral_loop.py` | `build/anim/neutral.webp` (2048x2048, 4x4), `neutral_strip.png`, `anim_report.json` |
| 8 | `08_rig_test.py` | `build/rigtest/contact_rig.png` (head, ears, paws, tail, hop, squash; front and 3/4 views) |
| 9 | `09_state_loops.py [--states all\|sad,happy,...] [--frames 32] [--quality 78] [--look ...]` | all 7 state animations, 32 frames each: `build/sheets/<state>_p0.webp`, `_p1.webp` (2 pages, each 2048x2048 = 4x4 of 512), `build/posters/<state>.webp`, `build/manifest.json` (fps, frames, cols, rows, cell, loop, posterFrame, pages[], bytes, ...), `build/anim/all_strips32.png` + `all_strips32_dark.png` (check pages, 32 small frames per state), `build/anim/frames/<state>/fNN.png`, `build/anim/loops_report.json` |
| 10 | `10_accessories.py [--only bow,medal] [--states all\|...] [--frames 32] [--no-layers] [--no-icons] [--no-contact]` | `build/accessories/`: `<id>/<state>_p0.webp`, `_p1.webp` + `<state>_poster.webp` (union-bbox cropped 4x4 pages of the 32 frames, cat = holdout, `null` in the manifest when never visible, e.g. most items in `peek`), `<id>/icon.png/.webp` (256, 3/4 view, transparent), `manifest.json`, `report.json`, `contact.png`, `contact_dark.png`, `contact_strips.png` |
| 11 | `11_icons.py [--expr neutral\|happy]` | `build/icons/`: `icon.png` (1024 RGB), `android-icon-foreground/background.png` (1024), `android-icon-monochrome.png` (432), `splash-icon.png` (1024), `favicon.png` (48), `existing-size/` (512/512/432/1024), `contact.png`, `compare_neutral_happy.png` |

### Sprite sheet contract (32 frames, task 48)

- Every state has 32 frames = 2 pages. Frame `f` is on page `floor(f / 16)`, cell `i = f % 16`, row-major: `col = i % 4`, `row = floor(i / 4)`.
  Cat page = 2048x2048 (cell 512). Accessory page = `4*w x 4*h` (cell `w x h` = union bbox of all 32 frames, same crop and cell size on both pages).
- Same loop durations as before the doubling: `neutral, sad, sleepy, happy, peek` 20 fps (1.6 s), `excited` 24 fps (1.33 s), `cheer` one shot, 24 fps (1.33 s).
- `manifest.json` (cat) per state: `fps, frames, cols (4), rows (4), cell (512), loop, posterFrame, pages [2 paths], bytes` (all pages), plus `pageBytes, poster, posterBytes, pageSize, framesPerPage, durationMs`.
  There is no `sheet` field any more. `cheer` poster frame = 12 (the peak).
- Accessory `manifest.json` per layer: `pages [2 paths], poster, frames, cols, rows, framesPerPage, cell [w,h], cellW, cellH, bbox, space, posterFrame, bytes, pageBytes, posterBytes, pageSize`, or `null`.
- The motion is authored once for a 16-frame reference (`loops_lib.REF_N`); all per-frame tables (blinks, ear twitches, cheer key frames, the settle after the cheer) are
  evaluated in that reference time `u = f * 16 / n` (`poses_lib.pulse_curve`, `table_state`, `hermite`), so any frame count works (`--frames N`; the sheet then has `ceil(N/16)` pages).
  Frames at even positions of the 32-frame loops equal the old 16-frame frames (pixel-identical for neutral, sad, happy, excited, peek and cheer up to the settle); only the `sleepy` head recovery and the end of `cheer` (settle after the landing) were deliberately softened. Stage 7 (`07_neutral_loop.py`, 16 frames) is unchanged and still produces the same bytes.

Stages 10 and 11 only add new folders under `build/` (`accessories/`, `icons/`); they never delete or rebuild the rest of `build/` and never touch `mobile/`.

Support modules: `cat_lib.py` (paths, stages, tail curve), `render_lib.py` (render settings, shared camera, lights),
`materials_lib.py` (both looks, decal mixers, `set_expression`), `rig_lib.py` (bones, pose helpers),
`acc_lib.py` (accessory models from primitives, bone-weighted to neck / chest / head; surface placement by ray casts on the rest-pose cat), `poses_lib.py` (state poses and the idle loop), `loops_lib.py` (per-state loop functions: base pose + motion, cheer key poses), `img_lib.py` (premultiplied downscale with colour bleed, contact sheets).
`rig_weights_view.py` is a debug tool (weight heat maps -> `build/rigtest/weights_sheet.png`).

## Settings

- Look: `config.json` `{"look": "pbr"}` (`pbr` = soft PBR + violet rim, `toon` = toon ramp + rim + outline).
  `--look` / `LOOK=` overrides it for a run. Chosen look is stored in the scene (`scene["cat_look"]`).
- One camera for every state (`render_lib.setup_camera`): 50 mm, 9 degrees looking down, cat height 68 % of the frame,
  ground line at 92 %, transparent background, view transform `Standard`.
- Render engine name is never hard-coded (`cat_lib.set_engine` tries the enum values with try/except).
- Expressions: Value nodes `expr_eye_half | eye_closed | eye_happy | eye_sad | mouth_open` in the cat material
  (0/1, keyable); `materials_lib.set_expression(eyes, mouth)` sets them statically.

## Known limits

See `.delegation/task43-report.md` (front legs are fused pads: raised arms are separate meshes, the model's own legs are
flattened against the belly in those poses).
