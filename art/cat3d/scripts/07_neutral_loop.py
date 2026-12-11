"""Stage 07: pipeline prototype for ONE state (neutral): 16-frame seamless loop -> 4x4 WebP sprite sheet.

  * poses and expression selectors are keyed (Action `cat_neutral` + the `expr_*` Value nodes), then rendered with
    scene.frame_set() so the whole chain (keyframes -> render) is exercised, not just static poses
  * render 1024 -> Lanczos 512 (premultiplied) + colour bleed -> 2048x2048 sheet -> WebP (design 5.7 settings)
  * outputs build/anim/frames/f00..f15.png (512), neutral.png (PNG sheet), neutral.webp, neutral_strip.png,
    anim_report.json (render time per frame, WebP size, loop-seam check)

    blender -b --factory-startup --python art/cat3d/scripts/07_neutral_loop.py -- [--samples 24] [--quality 78]
"""
import bpy, os, sys, json, time, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *
from render_lib import *
from rig_lib import *
from materials_lib import *
from poses_lib import *
from img_lib import *
import numpy as np
from PIL import Image


def key_expressions(frame):
    for mat in bpy.data.materials:
        if mat.node_tree is None or not mat.name.startswith("Cat_cat_"):
            continue
        for k, n in expr_nodes(mat).items():
            n.outputs[0].keyframe_insert("default_value", frame=frame)


def main():
    args = script_args()
    samples = opt(args, "--samples", 24, int)
    quality = opt(args, "--quality", 78, int)
    load_stage(5)
    sc = bpy.context.scene
    look = sc.get("cat_look", "pbr")
    setup_render(1024, samples)
    rig = rig_obj()
    anim = os.path.join(BUILD, "anim")
    frames_dir = os.path.join(anim, "frames")
    raw_dir = os.path.join(anim, "raw1024")
    for d in (frames_dir, raw_dir):
        os.makedirs(d, exist_ok=True)
    sc.frame_start, sc.frame_end = 1, LOOP_N
    # ---- key every frame (pose + expression)
    for f in range(LOOP_N):
        pose_neutral_loop(f)
        key_pose(f + 1, rig)
        key_expressions(f + 1)
    if rig.animation_data and rig.animation_data.action:
        rig.animation_data.action.name = "cat_neutral"
    # ---- render
    times = []
    small = []
    for f in range(LOOP_N):
        sc.frame_set(f + 1)
        p = os.path.join(raw_dir, "f%02d.png" % f)
        times.append(render_to(p))
        im = downscale(Image.open(p), 512)
        im.save(os.path.join(frames_dir, "f%02d.png" % f))
        small.append(im)
    # ---- sheet 4x4
    sheet = Image.new("RGBA", (2048, 2048), (0, 0, 0, 0))
    for i, im in enumerate(small):
        sheet.alpha_composite(im, ((i % 4) * 512, (i // 4) * 512))
    sheet.save(os.path.join(anim, "neutral.png"))
    webp = os.path.join(anim, "neutral.webp")
    sheet.save(webp, "WEBP", quality=quality, alpha_quality=90, method=6)
    size = os.path.getsize(webp)
    # decode check + PSNR of colour over opaque pixels
    back = Image.open(webp).convert("RGBA")
    a = np.asarray(sheet).astype(np.float32)
    b = np.asarray(back).astype(np.float32)
    m = a[..., 3] > 128
    mse = float(((a[..., :3][m] - b[..., :3][m]) ** 2).mean())
    psnr = 10 * np.log10(255.0 ** 2 / max(mse, 1e-9))
    # ---- strip (frames side by side) on the light background
    cell = 256
    strip = Image.new("RGBA", (cell * LOOP_N, cell), "#F7F6FC")
    for i, im in enumerate(small):
        strip.alpha_composite(im.resize((cell, cell), Image.LANCZOS), (i * cell, 0))
    strip.convert("RGB").save(os.path.join(anim, "neutral_strip.png"))
    # ---- loop seam: difference f15->f00 vs mean consecutive difference
    arr = [np.asarray(im).astype(np.float32)[..., :4] for im in small]
    def diff(x, y):
        return float(np.abs(x - y).mean())
    cons = [diff(arr[i], arr[(i + 1) % LOOP_N]) for i in range(LOOP_N)]
    report = {
        "look": look, "samples": samples, "frames": LOOP_N,
        "render_s_per_frame": [round(t, 3) for t in times],
        "render_s_first_frame": round(times[0], 3),
        "render_s_median": round(statistics.median(times), 3),
        "render_s_mean_without_first": round(statistics.mean(times[1:]), 3),
        "webp_bytes": size, "webp_kb": round(size / 1024, 1), "webp_quality": quality,
        "webp_psnr_db_vs_png": round(float(psnr), 1),
        "sheet_size": list(sheet.size),
        "seam_mean_abs_diff_f15_to_f00": round(cons[LOOP_N - 1], 3),
        "mean_abs_diff_consecutive": round(statistics.mean(cons[:-1]), 3),
        "blink_frames": {str(k): v for k, v in BLINK.items()}, "ear_twitch_frames": sorted(EAR_TWITCH),
    }
    json.dump(report, open(os.path.join(anim, "anim_report.json"), "w"), indent=1)
    print(json.dumps(report, indent=1))


main()
